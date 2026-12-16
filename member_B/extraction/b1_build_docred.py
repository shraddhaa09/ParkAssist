import json
import os
import sys
import random
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shared_utils import load_config, resolve_path, load_label_map


def doc_split(doc_id: str, cfg: dict) -> str:
    m = int(doc_id.replace("doc", ""))
    return "dev" if m <= cfg["splits"]["dev_end"] else "test"


def run_b1():
    cfg = load_config()
    random.seed(cfg["seed"])
    mode = cfg["mode"]
    _, docred_to_our = load_label_map(cfg)

    docs_path = resolve_path(cfg, cfg["paths"]["input"][mode]["docs_subset"])
    ent_path = resolve_path(cfg, cfg["paths"]["input"][mode]["entities"])

    with open(docs_path, "r", encoding="utf-8") as f:
        docs = json.load(f)
    ent_df = pd.read_csv(ent_path, dtype={"doc_id": str, "entity_id": int, "mention": str, "type": str, "sent_id": int, "tok_start": int, "tok_end": int})

    # Build sentences & token->char offset lookup
    sent_rows = []
    char_offsets = {}  # (doc_id, sent_id) -> list of (tok_start_char, tok_end_char)
    sent_texts = {}

    for doc in docs:
        did = doc["doc_id"]
        sp = doc_split(did, cfg)
        for sid, tokens in enumerate(doc["sents"]):
            # Plain space join as specified in B1
            offsets = []
            pos = 0
            for idx, tok in enumerate(tokens):
                if idx > 0:
                    pos += 1  # single space
                start = pos
                end = pos + len(tok)
                offsets.append((start, end))
                pos = end
            text = " ".join(tokens)
            sent_rows.append({"doc_id": did, "sent_id": sid, "text": text, "split": sp})
            char_offsets[(did, sid)] = offsets
            sent_texts[(did, sid)] = text

    sents_out_df = pd.DataFrame(sent_rows)
    sents_out_path = resolve_path(cfg, cfg["paths"]["outputs"]["docred_sentences"])
    sents_out_df.to_csv(sents_out_path, index=False, encoding="utf-8")

    # Convert entities.csv word positions to character positions
    gold_rows = []
    dropped_num = 0
    mismatches = 0
    per_doc_idx = {}

    for _, r in ent_df.iterrows():
        raw_type = str(r["type"]).strip()
        our_type = docred_to_our.get(raw_type)
        if our_type is None:
            dropped_num += 1
            continue
        did = str(r["doc_id"])
        sid = int(r["sent_id"])
        ts = int(r["tok_start"])
        te = int(r["tok_end"])
        offsets = char_offsets.get((did, sid))
        if offsets is None or ts < 0 or te > len(offsets) or ts >= te:
            mismatches += 1
            continue
        c_start = offsets[ts][0]
        c_end = offsets[te - 1][1]
        stext = sent_texts[(did, sid)]
        extracted = stext[c_start:c_end]
        if extracted != str(r["mention"]):
            mismatches += 1
        idx = per_doc_idx.get(did, 0)
        per_doc_idx[did] = idx + 1
        gold_rows.append({
            "mention_id": f"{did}_m{idx:04d}",
            "doc_id": did,
            "sent_id": sid,
            "char_start": c_start,
            "char_end": c_end,
            "text": extracted,
            "type": our_type,
            "split": doc_split(did, cfg),
            "orig_entity_id": int(r["entity_id"]),
            "orig_mention": str(r["mention"]),
        })

    gold_df = pd.DataFrame(gold_rows)
    gold_out_path = resolve_path(cfg, cfg["paths"]["outputs"]["docred_entities_gold"])
    gold_df.to_csv(gold_out_path, index=False, encoding="utf-8")

    # Validate 30 random gold mentions (seed 42)
    sample_n = min(30, len(gold_df))
    sample = gold_df.sample(n=sample_n, random_state=cfg["seed"])
    sample_ok = sum(1 for _, r in sample.iterrows() if sent_texts[(r["doc_id"], int(r["sent_id"]))][int(r["char_start"]):int(r["char_end"])] == r["orig_mention"])
    all_ok = sum(1 for _, r in gold_df.iterrows() if sent_texts[(r["doc_id"], int(r["sent_id"]))][int(r["char_start"]):int(r["char_end"])] == r["orig_mention"])

    print(f"B1 Complete ({mode}): {len(sents_out_df)} sentences, {len(gold_df)} gold entities (dropped {dropped_num} NUM).")
    print(f"30-sample exact match: {sample_ok}/{sample_n} | Full exact match: {all_ok}/{len(gold_df)} | Mismatches: {mismatches}")

    log_path = os.path.join(cfg["_base_dir"], "docs", "log.md")
    with open(log_path, "a", encoding="utf-8") as lf:
        lf.write(f"## B1 & B2 ({mode})\n")
        lf.write(f"- `entities.csv` columns inspected: `['doc_id', 'entity_id', 'mention', 'type', 'sent_id', 'tok_start', 'tok_end']` ({len(ent_df)} rows).\n")
        lf.write(f"- Rebuilt `{len(sents_out_df)}` sentences in `outputs/docred_sentences.csv` (`dev`: {int((sents_out_df['split']=='dev').sum())}, `test`: {int((sents_out_df['split']=='test').sum())}).\n")
        lf.write(f"- Converted `{len(gold_df)}` gold mentions in `outputs/docred_entities_gold.csv` (dropped `{dropped_num}` `NUM` mentions per `label_map.csv`).\n")
        lf.write(f"- Validation (seed 42): `{sample_ok}/{sample_n}` random sample exact matches; `{all_ok}/{len(gold_df)}` total exact matches (`{mismatches}` mismatches).\n\n")


if __name__ == "__main__":
    run_b1()
