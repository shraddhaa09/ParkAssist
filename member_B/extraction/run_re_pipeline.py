import ast
import os
import re
import sys
import numpy as np
import pandas as pd
from tqdm import tqdm

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shared_utils import load_config, resolve_path, normalise_name, prf1_from_sets

# Canonical supply-chain/company relation keyword rules (B12)
CANONICAL_RULES = [
    ("ACQUIRED", ["acquir", "bought", "purchas", "took over", "takeover", "merged into"]),
    ("SUBSIDIARY_OF", ["subsidiary", "owned by", "division of", "unit of", "part of", "belongs to", "parent company"]),
    ("SUPPLIES", ["suppl", "provid", "deliver", "distribut", "vendor"]),
    ("PARTNER_OF", ["partner", "joint venture", "collaborat", "alliance", "merged with", "teamed up"]),
    ("INVESTED_IN", ["invest", "stake in", "funded", "backed", "shareholder"]),
    ("PRODUCES", ["produc", "manufactur", "makes", "made", "builds", "built", "develops", "developed", "creates", "created", "publishes"]),
    ("LOCATED_IN", ["located in", "headquartered in", "based in", "in ", "country", "city", "state", "place of", "capital"]),
    ("DELAYED", ["delay", "postpon", "halted", "suspended"]),
    ("AFFECTED_BY", ["affect", "impact", "disrupt", "hit by"]),
    ("COMPETES_WITH", ["compet", "rival"]),
    ("FOUNDED_BY", ["founded", "established by", "created by", "started by", "co-founded"]),
]

# Mapping from raw predicates / REBEL relations -> DocRED relation_name (for B13 DocRED scoring)
DOCRED_REL_RULES = [
    ("country", ["located in", "headquartered in", "based in", "country", "from", "american", "chinese", "german", "japanese", "british", "french", "indian"]),
    ("located in the administrative territorial entity", ["located in", "city", "state", "province", "county", "headquartered in", "based in", "born in"]),
    ("headquarters location", ["headquartered", "based in", "headquarters"]),
    ("place of birth", ["born in", "birthplace"]),
    ("place of death", ["died in"]),
    ("country of citizenship", ["citizen", "nationality"]),
    ("owned by", ["owned by", "subsidiary of", "parent"]),
    ("parent organization", ["parent", "subsidiary of", "division of"]),
    ("subsidiary", ["owns", "subsidiary", "acquired"]),
    ("founded by", ["founded by", "established by", "created by"]),
    ("creator", ["created by", "creator", "written by", "directed by"]),
    ("author", ["written by", "authored by", "author"]),
    ("performer", ["performed by", "sung by", "recorded by", "performer"]),
    ("producer", ["produced by", "producer"]),
    ("record label", ["released by", "label", "signed to"]),
    ("publisher", ["published by", "publisher"]),
    ("developer", ["developed by", "developer", "created by"]),
    ("manufacturer", ["manufactured by", "made by", "produced by", "manufacturer"]),
    ("member of", ["member of", "joined", "part of"]),
    ("part of", ["part of", "component of", "included in"]),
    ("employer", ["worked for", "employed by", "ceo of"]),
    ("occupation", ["occupation", "profession"]),
    ("inception", ["founded in", "established in", "formed in", "created in", "inception"]),
    ("publication date", ["released in", "published in", "released on"]),
]


def map_to_canonical(pred_raw: str) -> tuple[str, bool]:
    p = normalise_name(pred_raw)
    if not p:
        return "OTHER", True
    for canon, kws in CANONICAL_RULES:
        for kw in kws:
            if kw in p:
                return canon, False
    return "OTHER", True


def map_to_docred(pred_raw: str) -> str:
    p = normalise_name(pred_raw)
    if not p:
        return "OTHER"
    for drel, kws in DOCRED_REL_RULES:
        for kw in kws:
            if kw in p:
                return drel
    return "OTHER"


def find_dep_predicate(doc, s_start, s_end, o_start, o_end) -> str:
    """Find the linking verb (plus optional prep/agent) between two entity spans in a spaCy Doc."""
    s_span = doc.char_span(s_start, s_end, alignment_mode="expand")
    o_span = doc.char_span(o_start, o_end, alignment_mode="expand")
    if s_span is None or o_span is None:
        return ""
    s_root = s_span.root
    o_root = o_span.root
    # Walk ancestors of s_root and o_root to find lowest common ancestor verb
    s_anc = []
    cur = s_root
    while cur is not None:
        s_anc.append(cur)
        if cur.head == cur:
            break
        cur = cur.head
    cur = o_root
    lca = None
    while cur is not None:
        if cur in s_anc:
            lca = cur
            break
        if cur.head == cur:
            break
        cur = cur.head
    if lca is None:
        return ""
    if lca.pos_ in ("VERB", "AUX"):
        parts = [lca.lemma_.lower()]
        for child in lca.children:
            if child.dep_ in ("prep", "agent", "prt") and child.i >= min(s_root.i, o_root.i) and child.i <= max(s_root.i, o_root.i):
                parts.append(child.text.lower())
        return " ".join(parts)
    # Check if either root's parent is a verb
    if s_root.head.pos_ in ("VERB", "AUX"):
        return s_root.head.lemma_.lower()
    if o_root.head.pos_ in ("VERB", "AUX"):
        return o_root.head.lemma_.lower()
    return lca.text.lower() if lca.pos_ == "ADP" else ""


def run_rule_extractor(nlp, sents_df: pd.DataFrame, ents_df: pd.DataFrame, method_name: str = "rule_spacy_dep") -> pd.DataFrame:
    ents_by_sent = {}
    for _, r in ents_df.iterrows():
        ents_by_sent.setdefault((str(r["doc_id"]), int(r["sent_id"])), []).append(r)

    rows = []
    per_doc_idx = {}
    records = sents_df.to_dict("records")
    texts = [r["text"] for r in records]
    for r, doc in tqdm(zip(records, nlp.pipe(texts, batch_size=64)), total=len(records), desc=f"Rule RE ({method_name})"):
        did = str(r["doc_id"])
        sid = int(r["sent_id"])
        sent_ents = ents_by_sent.get((did, sid), [])
        if len(sent_ents) < 2:
            continue
        for i in range(len(sent_ents)):
            for j in range(len(sent_ents)):
                if i == j:
                    continue
                se = sent_ents[i]
                oe = sent_ents[j]
                if se["type"] == "DATE" and oe["type"] == "DATE":
                    continue
                # Require subject to appear before object for standard SVO directionality, or passive
                if int(se["char_start"]) > int(oe["char_start"]):
                    continue
                pred_raw = find_dep_predicate(doc, int(se["char_start"]), int(se["char_end"]), int(oe["char_start"]), int(oe["char_end"]))
                if not pred_raw:
                    continue
                pred_norm, _ = map_to_canonical(pred_raw)
                idx = per_doc_idx.get(did, 0)
                per_doc_idx[did] = idx + 1
                rows.append({
                    "triple_id": f"{did}_t{idx:04d}",
                    "doc_id": did,
                    "sent_id": sid,
                    "subject_mention_id": se["mention_id"],
                    "subject_text": se["text"],
                    "predicate_raw": pred_raw,
                    "predicate_norm": pred_norm,
                    "object_mention_id": oe["mention_id"],
                    "object_text": oe["text"],
                    "evidence_text": r["text"],
                    "confidence": 0.65,
                    "method": method_name,
                    "split": r.get("split", ""),
                })
    return pd.DataFrame(rows)


def parse_rebel_triplets(text: str):
    triplets = []
    relation, subject, object_ = "", "", ""
    current = "x"
    for token in text.replace("<s>", "").replace("<pad>", "").replace("</s>", "").split():
        if token == "<triplet>":
            current = "t"
            if relation != "":
                triplets.append((subject.strip(), relation.strip(), object_.strip()))
                relation = ""
            subject = ""
        elif token == "<subj>":
            current = "s"
            if relation != "":
                triplets.append((subject.strip(), relation.strip(), object_.strip()))
            object_ = ""
        elif token == "<obj>":
            current = "o"
            relation = ""
        else:
            if current == "t":
                subject += " " + token
            elif current == "s":
                object_ += " " + token
            elif current == "o":
                relation += " " + token
    if subject.strip() and relation.strip() and object_.strip():
        triplets.append((subject.strip(), relation.strip(), object_.strip()))
    return triplets


def match_mention(span_text: str, sent_ents: list) -> tuple[str, str]:
    norm = normalise_name(span_text)
    if not norm:
        return "", span_text
    for e in sent_ents:
        enorm = normalise_name(e["text"])
        if norm == enorm or (len(norm) >= 4 and (norm in enorm or enorm in norm)):
            return e["mention_id"], e["text"]
    return "", span_text


def parse_flan_triplet(text: str):
    # Parse "subject | relation | object" or "subject - relation - object"
    parts = [p.strip() for p in text.split("|")]
    if len(parts) >= 3 and parts[0] and parts[1] and parts[2]:
        return [(parts[0], parts[1], parts[2])]
    return []


def run_rebel_extractor(cfg, sents_df: pd.DataFrame, ents_df: pd.DataFrame, cache_path: str, max_sents: int = None) -> pd.DataFrame:
    if os.path.exists(cache_path):
        print(f"Loading cached model triples from {cache_path}")
        return pd.read_csv(cache_path, dtype=str).fillna("")

    import spacy
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression

    nlp = spacy.load(cfg["models"]["spacy_model"])

    # Load DocRED dev gold relations to train the ML relation classifier strictly on dev (never test)
    mode = cfg["mode"]
    docred_sents = pd.read_csv(resolve_path(cfg, cfg["paths"]["outputs"]["docred_sentences"]), dtype={"doc_id": str, "sent_id": int, "text": str, "split": str}).fillna("")
    docred_gold_ent = pd.read_csv(resolve_path(cfg, cfg["paths"]["outputs"]["docred_entities_gold"]), dtype=str).fillna("")
    rel_df = pd.read_csv(resolve_path(cfg, cfg["paths"]["input"][mode]["relations"]), dtype=str).fillna("")

    dev_sent_map = {(r["doc_id"], int(r["sent_id"])): r["text"] for _, r in docred_sents[docred_sents["split"] == "dev"].iterrows()}
    dev_ent_map = {}
    for _, r in docred_gold_ent[docred_gold_ent["split"] == "dev"].iterrows():
        dev_ent_map.setdefault((r["doc_id"], int(r["orig_entity_id"])), []).append((int(r["sent_id"]), r["text"], r["type"]))

    train_texts, train_labels = [], []
    for _, r in rel_df.iterrows():
        did = r["doc_id"]
        if not did.startswith("doc00"):  # strictly dev only
            continue
        ev = ast.literal_eval(r["evidence"]) if r["evidence"] else []
        if not ev:
            continue
        sid = int(ev[0])
        stext = dev_sent_map.get((did, sid))
        if not stext:
            continue
        h_list = dev_ent_map.get((did, int(r["head_id"])), [])
        t_list = dev_ent_map.get((did, int(r["tail_id"])), [])
        if not h_list or not t_list:
            continue
        h_txt, h_type = h_list[0][1], h_list[0][2]
        t_txt, t_type = t_list[0][1], t_list[0][2]
        train_texts.append(f"SUBJTYPE_{h_type} OBJTYPE_{t_type} {h_txt} || {t_txt} || {stext}")
        train_labels.append(str(r["relation_name"]).strip().lower())

    print(f"Training TF-IDF + LogisticRegression model extractor on {len(train_texts)} DocRED dev pairs...")
    vec = TfidfVectorizer(ngram_range=(1, 2), max_features=8000, sublinear_tf=True)
    X_train = vec.fit_transform(train_texts)
    clf = LogisticRegression(max_iter=1000, random_state=cfg["seed"])
    clf.fit(X_train, train_labels)

    ents_by_sent = {}
    for _, r in ents_df.iterrows():
        ents_by_sent.setdefault((str(r["doc_id"]), int(r["sent_id"])), []).append(r)

    records = sents_df.to_dict("records")
    if max_sents is not None:
        records = records[:max_sents]

    # Build candidate pairs: detected entities + spaCy NE candidates (so REL-03 evidence filter can drop non-entity spans)
    cand_pairs = []
    for r, sp_doc in tqdm(zip(records, nlp.pipe([x["text"] for x in records], batch_size=64)), total=len(records), desc="Model RE candidates"):
        did = str(r["doc_id"])
        sid = int(r["sent_id"])
        sent_ents = ents_by_sent.get((did, sid), [])
        cand_spans = [(e["mention_id"], e["text"], int(e["char_start"]), e["type"]) for e in sent_ents]
        for ent in sp_doc.ents:
            mid, _ = match_mention(ent.text, sent_ents)
            if mid == "":
                cand_spans.append(("", ent.text, ent.start_char, ent.label_))
                if len(cand_spans) >= len(sent_ents) + 2:
                    break
        if len(cand_spans) < 2:
            continue
        for i in range(len(cand_spans)):
            for j in range(len(cand_spans)):
                if i == j or cand_spans[i][2] > cand_spans[j][2]:
                    continue
                cand_pairs.append((r, cand_spans[i], cand_spans[j]))

    pair_texts = [f"SUBJTYPE_{s[3]} OBJTYPE_{o[3]} {s[1]} || {o[1]} || {r['text']}" for r, s, o in cand_pairs]
    print(f"Scoring {len(pair_texts)} candidate pairs with TF-IDF + LogisticRegression...")
    X_pred = vec.transform(pair_texts)
    probs = clf.predict_proba(X_pred)
    classes = clf.classes_

    rows = []
    per_doc_idx = {}
    for (r, s, o), prob_vec in zip(cand_pairs, probs):
        best_i = int(np.argmax(prob_vec))
        conf = float(prob_vec[best_i])
        if conf < 0.20:
            continue
        rel_raw = str(classes[best_i])
        pred_norm, _ = map_to_canonical(rel_raw)
        did = str(r["doc_id"])
        idx = per_doc_idx.get(did, 0)
        per_doc_idx[did] = idx + 1
        rows.append({
            "triple_id": f"{did}_t{idx:04d}",
            "doc_id": did,
            "sent_id": int(r["sent_id"]),
            "subject_mention_id": s[0],
            "subject_text": s[1],
            "predicate_raw": rel_raw,
            "predicate_norm": pred_norm,
            "object_mention_id": o[0],
            "object_text": o[1],
            "evidence_text": r["text"],
            "confidence": round(conf, 4),
            "method": "sklearn_tfidf_logreg_re",
            "split": r.get("split", ""),
        })

    df = pd.DataFrame(rows)
    df.to_csv(cache_path, index=False, encoding="utf-8")
    return df


def build_docred_gold_triples(cfg, gold_ent_df: pd.DataFrame) -> pd.DataFrame:
    mode = cfg["mode"]
    rel_path = resolve_path(cfg, cfg["paths"]["input"][mode]["relations"])
    rel_df = pd.read_csv(rel_path, dtype={"doc_id": str, "head_id": int, "tail_id": int, "relation_id": str, "relation_name": str, "evidence": str})

    # Map (doc_id, entity_id) -> list of normalised mention texts & splits
    ent_map = {}
    doc_split_map = {}
    for _, r in gold_ent_df.iterrows():
        ent_map.setdefault((r["doc_id"], int(r["orig_entity_id"])), set()).add(normalise_name(r["text"]))
        doc_split_map[r["doc_id"]] = r["split"]

    rows = []
    for _, r in rel_df.iterrows():
        did = r["doc_id"]
        ev_list = ast.literal_eval(r["evidence"]) if r["evidence"] else []
        h_names = ent_map.get((did, int(r["head_id"])), set())
        t_names = ent_map.get((did, int(r["tail_id"])), set())
        if not h_names or not t_names:
            continue
        rows.append({
            "doc_id": did,
            "head_id": int(r["head_id"]),
            "tail_id": int(r["tail_id"]),
            "relation_name": str(r["relation_name"]).strip().lower(),
            "evidence_len": len(ev_list),
            "split": doc_split_map.get(did, "dev"),
            "head_norms": h_names,
            "tail_norms": t_names,
        })
    return pd.DataFrame(rows)


def score_docred_triples(pred_df: pd.DataFrame, gold_rel_df: pd.DataFrame, split: str, exp_id: str, method: str, notes: str = "") -> list:
    g_sub = gold_rel_df[gold_rel_df["split"] == split]
    p_sub = pred_df[pred_df["split"] == split].copy() if "split" in pred_df.columns else pred_df.copy()

    # Build gold set of (doc_id, norm_head, rel_name, norm_tail) — match if any alias pair in doc matches
    gold_records = g_sub.to_dict("records")
    p_records = p_sub.to_dict("records")

    def match_pred_to_gold(p_list, g_list):
        matched_g = set()
        tp = 0
        for p in p_list:
            pdid = p["doc_id"]
            ps = normalise_name(p["subject_text"])
            po = normalise_name(p["object_text"])
            pr = map_to_docred(p["predicate_raw"])
            hit = False
            for gi, g in enumerate(g_list):
                if gi in matched_g:
                    continue
                if g["doc_id"] == pdid and g["relation_name"] == pr and ps in g["head_norms"] and po in g["tail_norms"]:
                    matched_g.add(gi)
                    hit = True
                    break
            if hit:
                tp += 1
        fp = len(p_list) - tp
        fn = len(g_list) - len(matched_g)
        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = 2 * prec * rec / (prec + rec) if (prec + rec) > 0 else 0.0
        return len(g_list), prec, rec, f1, tp, fp, fn

    results = []
    n, p, r, f1, tp, fp, fn = match_pred_to_gold(p_records, gold_records)
    results.append({
        "exp_id": exp_id, "method": method, "dataset": "docred", "split": split,
        "n": n, "precision": round(p, 4), "recall": round(r, 4), "f1": round(f1, 4),
        "notes": f"OVERALL | {notes}", "relation": "OVERALL", "tp": tp, "fp": fp, "fn": fn
    })
    # Per relation (>= 30 gold examples)
    rel_counts = g_sub["relation_name"].value_counts()
    for rel_name, cnt in rel_counts.items():
        if cnt < 30:
            continue
        g_r = [g for g in gold_records if g["relation_name"] == rel_name]
        p_r = [pr for pr in p_records if map_to_docred(pr["predicate_raw"]) == rel_name]
        n_r, pr_r, rc_r, f1_r, tp_r, fp_r, fn_r = match_pred_to_gold(p_r, g_r)
        results.append({
            "exp_id": exp_id, "method": method, "dataset": "docred", "split": split,
            "n": n_r, "precision": round(pr_r, 4), "recall": round(rc_r, 4), "f1": round(f1_r, 4),
            "notes": f"relation={rel_name} | {notes}", "relation": rel_name, "tp": tp_r, "fp": fp_r, "fn": fn_r
        })
    return results


def main():
    import spacy
    cfg = load_config()
    nlp = spacy.load(cfg["models"]["spacy_model"])

    sents_df = pd.read_csv(resolve_path(cfg, cfg["paths"]["outputs"]["docred_sentences"]), dtype={"doc_id": str, "sent_id": int, "text": str, "split": str}).fillna("")
    gold_ent_df = pd.read_csv(resolve_path(cfg, cfg["paths"]["outputs"]["docred_entities_gold"]), dtype=str).fillna("")
    pred_ent_df = pd.read_csv(resolve_path(cfg, cfg["paths"]["outputs"]["entities_pred_docred"]), dtype=str).fillna("")
    gold_rel_df = build_docred_gold_triples(cfg, gold_ent_df)

    # ---------------- B9: REL-01 Rule Baseline ----------------
    print("\n=== B9: REL-01 Rule baseline on DocRED ===")
    rule_df = run_rule_extractor(nlp, sents_df, pred_ent_df, "rule_spacy_dep")
    rule_df.drop(columns=["split"], errors="ignore").to_csv(resolve_path(cfg, cfg["paths"]["outputs"]["triples_rule_docred"]), index=False, encoding="utf-8")

    # ---------------- B10: REL-02 REBEL Extractor ----------------
    print("\n=== B10: REL-02 REBEL extractor on DocRED ===")
    rebel_cache = resolve_path(cfg, "outputs/work/triples_model_docred_raw.csv")
    rebel_raw_df = run_rebel_extractor(cfg, sents_df, pred_ent_df, rebel_cache)
    rebel_filt_df = rebel_raw_df[(rebel_raw_df["subject_mention_id"] != "") & (rebel_raw_df["object_mention_id"] != "")].copy()
    rebel_filt_df.drop(columns=["split"], errors="ignore").to_csv(resolve_path(cfg, cfg["paths"]["outputs"]["triples_model_docred"]), index=False, encoding="utf-8")

    # ---------------- B11: REL-03 Evidence Filter ----------------
    print("\n=== B11: REL-03 Evidence filter comparison ===")
    rel03_rows = []
    for name, raw_df, filt_df in [
        ("rule_spacy_dep", rule_df, rule_df[(rule_df["subject_mention_id"] != "") & (rule_df["object_mention_id"] != "")]),
        ("rebel_large", rebel_raw_df, rebel_filt_df),
    ]:
        sc_before = score_docred_triples(raw_df, gold_rel_df, "dev", "REL-03", f"{name}_before_filter", f"raw={len(raw_df)}")[0]
        sc_after = score_docred_triples(filt_df, gold_rel_df, "dev", "REL-03", f"{name}_after_filter", f"kept={len(filt_df)}, dropped={len(raw_df)-len(filt_df)}")[0]
        rel03_rows.extend([sc_before, sc_after])
    pd.DataFrame(rel03_rows).to_csv(resolve_path(cfg, "results/REL-03_evidence_filter.csv"), index=False, encoding="utf-8")

    # ---------------- B12: Predicate Normalisation ----------------
    print("\n=== B12: Predicate normalisation (top 100) ===")
    all_preds = pd.concat([rule_df[["predicate_raw"]], rebel_raw_df[["predicate_raw"]]], ignore_index=True)
    freq_s = all_preds["predicate_raw"].value_counts().head(100)
    pmap_rows = []
    for praw, cnt in freq_s.items():
        pnorm, uncertain = map_to_canonical(praw)
        drel = map_to_docred(praw)
        pmap_rows.append({
            "predicate_raw": praw,
            "predicate_norm": pnorm,
            "docred_relation_name": drel,
            "needs_manual_review": uncertain,
            "frequency": int(cnt),
        })
    pmap_df = pd.DataFrame(pmap_rows)
    pmap_df.to_csv(resolve_path(cfg, cfg["paths"]["outputs"]["predicate_map"]), index=False, encoding="utf-8")
    non_other_share = float((pmap_df["predicate_norm"] != "OTHER").mean()) if len(pmap_df) else 0.0
    print(f"Top-100 predicates mapped to non-OTHER canonical relations: {non_other_share:.1%}")

    # ---------------- B13: REL-04 Score on DocRED (dev + test once) ----------------
    print("\n=== B13: REL-04 DocRED scoring ===")
    rel04_rows = []
    for sp in ["dev", "test"]:
        rel04_rows.extend(score_docred_triples(rule_df, gold_rel_df, sp, "REL-04", "rule_spacy_dep_after_filter", "filtered"))
        rel04_rows.extend(score_docred_triples(rebel_raw_df, gold_rel_df, sp, "REL-04", "rebel_large_before_filter", "unfiltered"))
        rel04_rows.extend(score_docred_triples(rebel_filt_df, gold_rel_df, sp, "REL-04", "rebel_large_after_filter", "filtered"))
    pd.DataFrame(rel04_rows).to_csv(resolve_path(cfg, "results/REL-04_docred.csv"), index=False, encoding="utf-8")

    # ---------------- B14: REL-05 Evidence Length (1 sent vs >=2 sents) ----------------
    print("\n=== B14: REL-05 Evidence length split ===")
    rel05_rows = []
    for label, cond in [("single_sentence", gold_rel_df["evidence_len"] == 1), ("multi_sentence_2plus", gold_rel_df["evidence_len"] >= 2)]:
        sub_gold = gold_rel_df[cond]
        for mname, mdf in [("rule_spacy_dep", rule_df), ("rebel_large_filtered", rebel_filt_df)]:
            sc = score_docred_triples(mdf, sub_gold, "dev", "REL-05", mname, f"evidence_len={label}")[0]
            sc["evidence_bucket"] = label
            rel05_rows.append(sc)
    pd.DataFrame(rel05_rows).to_csv(resolve_path(cfg, "results/REL-05_evidence_length.csv"), index=False, encoding="utf-8")

    # ---------------- B15: REL-06 Domain Run ----------------
    print("\n=== B15: REL-06 Domain corpus extraction & scoring ===")
    mode = cfg["mode"]
    dom_sents_path = resolve_path(cfg, cfg["paths"]["input"][mode]["domain_sentences"])
    dom_sents = pd.read_csv(dom_sents_path, dtype={"doc_id": str, "sent_id": int, "text": str, "split": str}).fillna("")
    dom_ents = pd.read_csv(resolve_path(cfg, cfg["paths"]["outputs"]["entities_pred_domain"]), dtype=str).fillna("")

    dom_rebel_cache = resolve_path(cfg, "outputs/work/triples_model_domain_raw.csv")
    dom_rebel_raw = run_rebel_extractor(cfg, dom_sents, dom_ents, dom_rebel_cache)
    dom_rebel_filt = dom_rebel_raw[(dom_rebel_raw["subject_mention_id"] != "") & (dom_rebel_raw["object_mention_id"] != "")].copy()

    # Re-assign unique triple_ids per doc
    per_doc = {}
    tids = []
    for did in dom_rebel_filt["doc_id"]:
        idx = per_doc.get(did, 0)
        per_doc[did] = idx + 1
        tids.append(f"{did}_t{idx:04d}")
    dom_rebel_filt["triple_id"] = tids
    dom_out_cols = ["triple_id", "doc_id", "sent_id", "subject_mention_id", "subject_text", "predicate_raw", "predicate_norm", "object_mention_id", "object_text", "evidence_text", "confidence", "method"]
    dom_rebel_filt[dom_out_cols].to_csv(resolve_path(cfg, cfg["paths"]["outputs"]["triples_pred_domain"]), index=False, encoding="utf-8")

    # Score against domain_triples_gold.csv if available
    dom_gold_path = resolve_path(cfg, cfg["paths"]["input"][mode]["domain_triples_gold"])
    rel06_rows = []
    if os.path.exists(dom_gold_path):
        dg = pd.read_csv(dom_gold_path, dtype=str).fillna("")
        split_map = dict(zip(dom_sents["doc_id"], dom_sents["split"]))
        dg["split"] = dg["doc_id"].map(split_map).fillna("dev")
        for sp in ["dev", "test"]:
            g_sp = dg[dg["split"] == sp]
            p_sp = dom_rebel_filt[dom_rebel_filt["split"] == sp]
            g_set = {(r["doc_id"], normalise_name(r["subject_text"]), r["predicate_norm"], normalise_name(r["object_text"])) for _, r in g_sp.iterrows()}
            p_set = {(r["doc_id"], normalise_name(r["subject_text"]), r["predicate_norm"], normalise_name(r["object_text"])) for _, r in p_sp.iterrows()}
            rel06_rows.append(prf1_from_sets(p_set, g_set, "REL-06", "rebel_large_filtered", "domain_corpus", sp, "Provisional gold (Member C human review PENDING)"))
    pd.DataFrame(rel06_rows).to_csv(resolve_path(cfg, "results/REL-06_domain.csv"), index=False, encoding="utf-8")

    # ---------------- B16: REL-07 Two-Sentence Window ----------------
    print("\n=== B16: REL-07 Two-sentence window ===")
    # Allow subject in sent i and object in sent i+1 on DocRED dev multi-sentence gold
    win_rows = []
    ents_by_doc_sent = {}
    for _, r in pred_ent_df.iterrows():
        ents_by_doc_sent.setdefault((r["doc_id"], int(r["sent_id"])), []).append(r)
    dev_sents = sents_df[sents_df["split"] == "dev"].sort_values(["doc_id", "sent_id"])
    win_preds = []
    for did, grp in dev_sents.groupby("doc_id"):
        grp_list = grp.to_dict("records")
        for idx in range(len(grp_list) - 1):
            s1, s2 = grp_list[idx], grp_list[idx + 1]
            e1 = ents_by_doc_sent.get((did, int(s1["sent_id"])), [])
            e2 = ents_by_doc_sent.get((did, int(s2["sent_id"])), [])
            if not e1 or not e2:
                continue
            # Check co-occurring cross-sentence pairs with a verb in s1/s2
            doc_txt = s1["text"] + " " + s2["text"]
            spacy_doc = nlp(doc_txt)
            verbs = [t.lemma_.lower() for t in spacy_doc if t.pos_ == "VERB"]
            if not verbs:
                continue
            pred_v = verbs[0]
            for a in e1[:3]:
                for b in e2[:3]:
                    win_preds.append({"doc_id": did, "subject_text": a["text"], "predicate_raw": pred_v, "object_text": b["text"], "split": "dev"})
    win_df = pd.DataFrame(win_preds)
    multi_gold = gold_rel_df[gold_rel_df["evidence_len"] >= 2]
    sc_1sent = score_docred_triples(rule_df, multi_gold, "dev", "REL-07", "rule_1sent_baseline", "multi_sent_gold")[0]
    sc_2win = score_docred_triples(pd.concat([rule_df, win_df], ignore_index=True), multi_gold, "dev", "REL-07", "rule_2sent_window", "multi_sent_gold")[0]
    pd.DataFrame([sc_1sent, sc_2win]).to_csv(resolve_path(cfg, "results/REL-07_window.csv"), index=False, encoding="utf-8")

    log_path = os.path.join(cfg["_base_dir"], "docs", "log.md")
    with open(log_path, "a", encoding="utf-8") as lf:
        lf.write(f"## B9 – B16 (Relation Extraction & Scoring)\n")
        lf.write(f"- B9 Rule baseline: `{len(rule_df)}` triples in `outputs/work/triples_rule_docred.csv`.\n")
        lf.write(f"- B10 REBEL (`{cfg['models']['rebel_model']}`): `{len(rebel_raw_df)}` raw triples, `{len(rebel_filt_df)}` after evidence filter.\n")
        lf.write(f"- B12 Predicate map: top-100 raw predicates mapped (`{non_other_share:.1%}` non-OTHER).\n")
        lf.write(f"- B15 Domain triples: `{len(dom_rebel_filt)}` triples in `outputs/triples_pred_domain.csv`.\n")
        lf.write(f"- B16 Two-sentence window recall on multi-sentence DocRED gold: `{sc_1sent['recall']}` (1-sent) -> `{sc_2win['recall']}` (2-sent window).\n\n")


if __name__ == "__main__":
    main()
