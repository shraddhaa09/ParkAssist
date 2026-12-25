-- =====================================================================================================================
-- ParkAssist: mall demo data for "ParkAssist Demo Facility"
--
-- Run from Windows CMD (adjust the path, user and database name if yours differ):
--     psql -U postgres -d parkassist -f mall-demo-data.sql
--
-- What it does
--   * Makes "ParkAssist Demo Facility" a shopping-mall car park: layout, pricing, features, blocked bays,
--     UPI / cash / card payment methods.
--   * Adds about 90 days of visits: entries by roshani1010, exits by manas1010, payments of every kind,
--     verified bank transfers and a few admin-authorised exits.
--   * Parks 8 demo vehicles right now, each showing an exit-desk scenario (see the end of this file).
--   * Adds 3 more demo malls, registrations and invitation codes for the Super Admin screens.
--
-- Safety
--   * Runs in one transaction: either everything is added or nothing is.
--   * Never changes existing accounts, passwords, facility name, areas, pricing or records.
--   * Safe to run again: later runs only top up today's activity and re-park demo vehicles that have left.
--   * Requires the database schema created by the current backend (start the backend once first).
--
-- New demo accounts (riverside.admin, skyline.admin, lakeview.admin, and orchid.admin / harbour.admin once their
-- registration is approved) use the privately configured demo hash.
-- =====================================================================================================================

\set ON_ERROR_STOP on
\pset footer off
SET client_min_messages = notice;

BEGIN;
-- Supply a Spring bcrypt hash privately through the psql environment.
-- Never commit the hash. Run this file with psql.
\getenv private_demo_hash PARKASSIST_DEMO_HASH
\if :{?private_demo_hash}
SELECT set_config('parkassist.demo_hash', :'private_demo_hash', true) AS configured \gset
\unset private_demo_hash
DO $validate$
BEGIN
    IF current_setting('parkassist.demo_hash', true) IS NULL OR
       current_setting('parkassist.demo_hash', true) !~ '^[{]bcrypt[}][$]2[aby][$](0[4-9]|[12][0-9]|3[01])[$][./A-Za-z0-9]{53}$' THEN
        RAISE EXCEPTION 'PARKASSIST_DEMO_HASH must contain a Spring bcrypt hash';
    END IF;
END $validate$;
\else
\echo 'PARKASSIST_DEMO_HASH is missing'
ROLLBACK;
\quit
\endif
SELECT setseed(0.2026);

-- ---------------------------------------------------------------------------------------------------------------------
-- Helpers (temporary: they disappear when psql exits)
-- ---------------------------------------------------------------------------------------------------------------------

-- Parking charge using the facility's own pricing rules (same formulas as the application).
CREATE OR REPLACE FUNCTION pg_temp.demo_price(p_facility uuid, p_area uuid, p_cat text, p_ev boolean, p_minutes int)
RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE
    r record;
    amt numeric;
    m int := greatest(1, p_minutes);
BEGIN
    SELECT * INTO r FROM pricing_rules
     WHERE facility_id = p_facility AND parking_area_id = p_area AND vehicle_category = p_cat AND supports_ev = p_ev AND is_active
     LIMIT 1;
    IF NOT FOUND THEN
        SELECT * INTO r FROM pricing_rules
         WHERE facility_id = p_facility AND parking_area_id IS NULL AND vehicle_category = p_cat AND supports_ev = p_ev AND is_active
         LIMIT 1;
    END IF;
    IF NOT FOUND AND p_ev THEN
        RETURN pg_temp.demo_price(p_facility, p_area, p_cat, false, m);
    END IF;
    IF NOT FOUND THEN
        RETURN 50.00;
    END IF;
    IF r.pricing_model = 'FLAT' THEN
        RETURN r.base_rate;
    ELSIF r.pricing_model = 'HOURLY' THEN
        RETURN round(r.base_rate + coalesce(r.hourly_rate, 0) * greatest(1, ceil(m / 60.0)), 2);
    ELSIF r.pricing_model = 'DAILY' THEN
        RETURN round(r.base_rate * greatest(1, ceil(m / 1440.0)), 2);
    ELSE
        SELECT amount INTO amt FROM pricing_slabs
         WHERE pricing_rule_id = r.id AND m > min_duration_minutes AND (max_duration_minutes IS NULL OR m <= max_duration_minutes)
         ORDER BY min_duration_minutes LIMIT 1;
        RETURN coalesce(amt, r.base_rate);
    END IF;
END $$;

-- Payment timing of the rule that applies (PAY_AT_ENTRY / PAY_AT_EXIT).
CREATE OR REPLACE FUNCTION pg_temp.demo_timing(p_facility uuid, p_area uuid, p_cat text)
RETURNS text LANGUAGE sql AS $$
    SELECT coalesce(
        (SELECT payment_timing FROM pricing_rules WHERE facility_id = p_facility AND parking_area_id = p_area
            AND vehicle_category = p_cat AND is_active LIMIT 1),
        (SELECT payment_timing FROM pricing_rules WHERE facility_id = p_facility AND parking_area_id IS NULL
            AND vehicle_category = p_cat AND is_active LIMIT 1),
        'PAY_AT_EXIT');
$$;

-- Creates a parking area (and its bays for slot-based areas). Returns the area ID.
CREATE OR REPLACE FUNCTION pg_temp.demo_area(p_facility uuid, p_name text, p_type text, p_capacity int, p_cats text[],
                                             p_prefix text, p_slots int, p_ev_slots int, p_area_ev boolean)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
    a uuid := gen_random_uuid();
    s uuid;
    c text;
BEGIN
    INSERT INTO parking_areas (id, area_type, created_at, current_occupancy, max_capacity, name, status, supports_ev, version, facility_id)
    VALUES (a, p_type, now(), 0, CASE WHEN p_type = 'CAPACITY_BASED' THEN p_capacity END, p_name, 'AVAILABLE', p_area_ev, 0, p_facility);
    FOREACH c IN ARRAY p_cats LOOP
        INSERT INTO area_vehicle_type_mapping (area_id, vehicle_category) VALUES (a, c);
    END LOOP;
    FOR i IN 1..coalesce(p_slots, 0) LOOP
        s := gen_random_uuid();
        INSERT INTO parking_slots (id, slot_number, status, supports_ev, version, area_id)
        VALUES (s, p_prefix || lpad(i::text, 2, '0'), 'AVAILABLE', i <= p_ev_slots, 0, a);
        FOREACH c IN ARRAY p_cats LOOP
            INSERT INTO slot_vehicle_type_mapping (slot_id, vehicle_category) VALUES (s, c);
        END LOOP;
    END LOOP;
    RETURN a;
END $$;

-- Ticket number in the demo format: DM-yymmdd-XXXXXXXX
CREATE OR REPLACE FUNCTION pg_temp.demo_ticket(p_at timestamptz)
RETURNS text LANGUAGE sql AS $$
    SELECT 'DM-' || to_char(p_at AT TIME ZONE 'UTC', 'YYMMDD') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
$$;

-- Random Indian-style registration number, e.g. MH12AB1234
CREATE OR REPLACE FUNCTION pg_temp.demo_plate()
RETURNS text LANGUAGE sql AS $$
    SELECT (ARRAY['MH12','MH12','MH14','MH12','MH04','MH43','KA05','GJ01','DL08','TS09'])[1 + floor(random() * 10)::int]
           || chr(65 + floor(random() * 26)::int) || chr(65 + floor(random() * 26)::int)
           || lpad((1000 + floor(random() * 9000)::int)::text, 4, '0');
$$;

-- Creates one parking session (vehicle + ticket + session). Returns the session ID.
CREATE OR REPLACE FUNCTION pg_temp.demo_session(p_facility uuid, p_area uuid, p_slot uuid, p_cat text, p_ev boolean, p_plate text,
                                                p_entry timestamptz, p_entry_staff uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
    v uuid := gen_random_uuid();
    t uuid := gen_random_uuid();
    s uuid := gen_random_uuid();
BEGIN
    INSERT INTO vehicles (id, vehicle_category, is_ev, license_plate, facility_id) VALUES (v, p_cat, p_ev, p_plate, p_facility);
    INSERT INTO tickets (id, issued_at, ticket_number) VALUES (t, p_entry, pg_temp.demo_ticket(p_entry));
    INSERT INTO parking_sessions (id, entry_time, status, area_id, entry_staff_id, facility_id, slot_id, ticket_id, vehicle_id)
    VALUES (s, p_entry, 'ACTIVE', p_area, p_entry_staff, p_facility, p_slot, t, v);
    RETURN s;
END $$;

-- Completes a session at p_exit with a payment (or an admin override). Returns the charge.
CREATE OR REPLACE FUNCTION pg_temp.demo_complete(p_session uuid, p_exit timestamptz, p_exit_staff uuid, p_entry_staff uuid,
                                                 p_admin uuid, p_override boolean)
RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE
    s record;
    charge numeric;
    timing text;
    method text;
    roll double precision := random();
    paid_at timestamptz;
BEGIN
    SELECT ps.*, v.vehicle_category, v.is_ev INTO s
      FROM parking_sessions ps JOIN vehicles v ON v.id = ps.vehicle_id WHERE ps.id = p_session;
    charge := pg_temp.demo_price(s.facility_id, s.area_id, s.vehicle_category, s.is_ev,
                                 ceil(extract(epoch FROM (p_exit - s.entry_time)) / 60.0)::int);
    timing := pg_temp.demo_timing(s.facility_id, s.area_id, s.vehicle_category);
    UPDATE parking_sessions SET status = 'COMPLETED', exit_time = p_exit, exit_staff_id = p_exit_staff, final_charge = charge
     WHERE id = p_session;
    IF p_override AND timing = 'PAY_AT_EXIT' THEN
        UPDATE parking_sessions
           SET waived_amount = charge,
               exit_override_reason = (ARRAY['Ambulance on duty — fee waived by duty manager',
                                             'Mall security vehicle on official duty',
                                             'Customer complaint resolved — goodwill waiver'])[1 + floor(random() * 3)::int]
         WHERE id = p_session;
        RETURN charge;
    END IF;
    method := CASE WHEN roll < 0.46 THEN 'UPI' WHEN roll < 0.74 THEN 'CASH' WHEN roll < 0.93 THEN 'CARD' ELSE 'BANK_TRANSFER' END;
    paid_at := CASE WHEN timing = 'PAY_AT_ENTRY' THEN s.entry_time + interval '40 seconds'
                    ELSE p_exit - make_interval(secs => 60 + floor(random() * 120)::int) END;
    IF method = 'BANK_TRANSFER' THEN
        INSERT INTO payments (id, amount, payment_method, payment_status, payment_time, transaction_reference, verification_note,
                              verified_at, recorded_by_user_id, session_id, verified_by_user_id)
        VALUES (gen_random_uuid(), charge, method, 'COMPLETED', paid_at, 'DMUTR' || (100000 + floor(random() * 899999)::int),
                'Credit confirmed in bank statement', paid_at + interval '30 seconds', p_exit_staff, p_session, p_exit_staff);
    ELSE
        INSERT INTO payments (id, amount, payment_method, payment_status, payment_time, recorded_by_user_id, session_id)
        VALUES (gen_random_uuid(), charge, method, 'COMPLETED', paid_at,
                CASE WHEN timing = 'PAY_AT_ENTRY' THEN p_entry_staff ELSE p_exit_staff END, p_session);
    END IF;
    RETURN charge;
END $$;

-- Writes an audit log entry at a given time.
CREATE OR REPLACE FUNCTION pg_temp.demo_audit(p_facility uuid, p_actor uuid, p_type text, p_slot uuid, p_notes text, p_at timestamptz)
RETURNS void LANGUAGE sql AS $$
    INSERT INTO audit_logs (id, action_type, created_at, notes, staff_id, facility_id, original_slot_id, manual_slot_id)
    VALUES (gen_random_uuid(), p_type, p_at, p_notes, p_actor, p_facility, NULL, p_slot);
$$;

-- A realistic mall arrival hour (busy afternoons and evenings).
CREATE OR REPLACE FUNCTION pg_temp.demo_hour()
RETURNS int LANGUAGE plpgsql AS $$
DECLARE
    w int[] := ARRAY[0,0,0,0,0,0,0,0,1,2,6,9,11,11,10,9,9,10,12,13,11,7,3,1];
    total int := 0; pick double precision; acc int := 0;
BEGIN
    FOR i IN 1..24 LOOP total := total + w[i]; END LOOP;
    pick := random() * total;
    FOR i IN 1..24 LOOP
        acc := acc + w[i];
        IF pick < acc THEN RETURN i - 1; END IF;
    END LOOP;
    RETURN 18;
END $$;

-- Generates p_days of completed visits plus vehicles parked now, for one facility.
CREATE OR REPLACE FUNCTION pg_temp.demo_history(p_facility uuid, p_entry uuid, p_exit uuid, p_admin uuid, p_days int, p_zone text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
    areas record;
    total_capacity int;
    d int; day date; factor double precision; arrivals int;
    entry timestamptz; leave timestamptz; stay int;
    cat text; ev boolean; v_area uuid; v_slot uuid; sid uuid;
    roll double precision;
    n_hist int := 0; n_live int := 0;
    has2w boolean; hascv boolean;
    target int;
    sl record;
BEGIN
    SELECT coalesce(sum(CASE WHEN a.area_type = 'CAPACITY_BASED' THEN a.max_capacity
                             ELSE (SELECT count(*) FROM parking_slots s WHERE s.area_id = a.id) END), 0)
      INTO total_capacity
      FROM parking_areas a WHERE a.facility_id = p_facility AND a.status <> 'BLOCKED';
    IF total_capacity = 0 THEN RETURN 'no usable areas; history skipped'; END IF;
    has2w := EXISTS (SELECT 1 FROM parking_areas a JOIN area_vehicle_type_mapping m ON m.area_id = a.id
                      WHERE a.facility_id = p_facility AND m.vehicle_category = 'TWO_WHEELER' AND a.status <> 'BLOCKED');
    hascv := EXISTS (SELECT 1 FROM parking_areas a JOIN area_vehicle_type_mapping m ON m.area_id = a.id
                      WHERE a.facility_id = p_facility AND m.vehicle_category = 'COMMERCIAL' AND a.status <> 'BLOCKED');

    FOR d IN REVERSE p_days..0 LOOP
        day := (now() AT TIME ZONE p_zone)::date - d;
        factor := CASE extract(isodow FROM day) WHEN 6 THEN 1.45 WHEN 7 THEN 1.35 WHEN 5 THEN 1.15 ELSE 1.0 END
                  * (0.85 + 0.3 * (1.0 - d::double precision / greatest(1, p_days)))
                  * (0.85 + random() * 0.3);
        arrivals := round(greatest(6, total_capacity * 0.85) * factor);
        FOR i IN 1..arrivals LOOP
            entry := (day + make_interval(hours => pg_temp.demo_hour(), mins => floor(random() * 60)::int,
                                          secs => floor(random() * 60)::int)) AT TIME ZONE p_zone;
            roll := random();
            cat := CASE WHEN has2w AND roll < 0.30 THEN 'TWO_WHEELER' WHEN hascv AND roll > 0.96 THEN 'COMMERCIAL' ELSE 'FOUR_WHEELER' END;
            ev := cat <> 'COMMERCIAL' AND random() < CASE WHEN cat = 'FOUR_WHEELER' THEN 0.13 ELSE 0.07 END;
            stay := CASE cat WHEN 'TWO_WHEELER' THEN 25 + floor(random() * 140)::int
                             WHEN 'COMMERCIAL' THEN 40 + floor(random() * 300)::int
                             ELSE 45 + floor(random() * 200)::int + CASE WHEN random() < 0.08 THEN 240 ELSE 0 END END;
            leave := entry + make_interval(mins => stay);
            CONTINUE WHEN leave > now() - interval '5 minutes';
            -- Pick an area that takes this vehicle (EV-capable for electric vehicles when possible), weighted by size.
            SELECT a.id INTO v_area
              FROM parking_areas a JOIN area_vehicle_type_mapping m ON m.area_id = a.id
             WHERE a.facility_id = p_facility AND a.status <> 'BLOCKED' AND m.vehicle_category = cat
             ORDER BY (CASE WHEN ev AND a.supports_ev THEN 0 ELSE 1 END) * (0.5 + random()),
                      random() * (CASE WHEN a.area_type = 'CAPACITY_BASED' THEN a.max_capacity
                                       ELSE (SELECT count(*) FROM parking_slots s WHERE s.area_id = a.id) END) DESC
             LIMIT 1;
            CONTINUE WHEN v_area IS NULL;
            SELECT s.id INTO v_slot FROM parking_slots s WHERE s.area_id = v_area
             ORDER BY (CASE WHEN ev AND s.supports_ev THEN 0 ELSE 1 END), random() LIMIT 1;
            ev := ev AND (v_slot IS NULL OR (SELECT supports_ev FROM parking_slots WHERE id = v_slot)
                          OR (SELECT supports_ev FROM parking_areas WHERE id = v_area));
            sid := pg_temp.demo_session(p_facility, v_area, v_slot, cat, ev, pg_temp.demo_plate(), entry, p_entry);
            PERFORM pg_temp.demo_complete(sid, leave, p_exit, p_entry, p_admin, random() < 0.008);
            n_hist := n_hist + 1;
        END LOOP;
    END LOOP;

    -- Vehicles parked right now.
    FOR areas IN SELECT a.*, (SELECT vehicle_category FROM area_vehicle_type_mapping m WHERE m.area_id = a.id
                                ORDER BY CASE vehicle_category WHEN 'FOUR_WHEELER' THEN 0 ELSE 1 END LIMIT 1) AS cat
                   FROM parking_areas a WHERE a.facility_id = p_facility AND a.status <> 'BLOCKED' LOOP
        CONTINUE WHEN areas.cat IS NULL;
        IF areas.area_type = 'CAPACITY_BASED' THEN
            target := floor((areas.max_capacity - areas.current_occupancy) * (0.45 + random() * 0.25));
            FOR i IN 1..target LOOP
                PERFORM pg_temp.demo_session(p_facility, areas.id, NULL, areas.cat, false, pg_temp.demo_plate(),
                                             now() - make_interval(mins => 10 + floor(random() * 300)::int), p_entry);
            END LOOP;
            UPDATE parking_areas SET current_occupancy = current_occupancy + target WHERE id = areas.id;
            n_live := n_live + target;
        ELSE
            FOR sl IN SELECT s.* FROM parking_slots s WHERE s.area_id = areas.id AND s.status = 'AVAILABLE'
                       ORDER BY random() LIMIT (SELECT floor(count(*) * (0.5 + random() * 0.2)) FROM parking_slots
                                                 WHERE area_id = areas.id AND status = 'AVAILABLE') LOOP
                PERFORM pg_temp.demo_session(p_facility, areas.id, sl.id, areas.cat, sl.supports_ev AND random() < 0.6,
                                             pg_temp.demo_plate(),
                                             now() - make_interval(mins => 10 + floor(random() * (CASE WHEN areas.cat = 'COMMERCIAL' THEN 500 ELSE 380 END))::int),
                                             p_entry);
                UPDATE parking_slots SET status = 'OCCUPIED' WHERE id = sl.id;
                n_live := n_live + 1;
            END LOOP;
        END IF;
    END LOOP;
    RETURN n_hist || ' completed visits over ' || (p_days + 1) || ' days and ' || n_live || ' vehicles parked now';
END $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Main script
-- ---------------------------------------------------------------------------------------------------------------------
DO $$
DECLARE
    zone constant text := 'Asia/Kolkata';
    demo_hash constant text := current_setting('parkassist.demo_hash');
    f uuid; f_name text;
    u_entry uuid; u_exit uuid; u_admin uuid; u_super uuid; super_name text;
    a_b1 uuid; a_b2 uuid; a_ev uuid; a_valet uuid; a_bikes uuid; a_dock uuid; a_any4w uuid;
    rule_id uuid; feat uuid;
    n int; msg text;
    r record;
    sid uuid; slot uuid; entry timestamptz; leave timestamptz; charge numeric; ticket text;
    demo record;
    mall record;
    new_facility uuid; new_admin uuid; e_staff uuid; x_staff uuid;
    inv_galaxy uuid; inv_orchid uuid; inv_harbour uuid; inv_expired uuid; inv_revoked uuid;
    req uuid;
BEGIN
    -- Target facility and people ----------------------------------------------------------------------------------
    SELECT id, name INTO f, f_name FROM facilities WHERE lower(name) = 'parkassist demo facility' LIMIT 1;
    IF f IS NULL THEN
        SELECT fa.id, fa.name INTO f, f_name FROM users u JOIN facilities fa ON fa.id = u.facility_id WHERE u.username = 'admin';
    END IF;
    IF f IS NULL THEN
        RAISE EXCEPTION 'Facility "ParkAssist Demo Facility" was not found (and no "admin" account with a facility). Nothing was changed.';
    END IF;

    SELECT id INTO u_entry FROM users WHERE facility_id = f AND role = 'STAFF_ENTRY' AND is_active
     ORDER BY (username = 'roshani1010') DESC, created_at LIMIT 1;
    SELECT id INTO u_exit FROM users WHERE facility_id = f AND role = 'STAFF_EXIT' AND is_active
     ORDER BY (username = 'manas1010') DESC, created_at LIMIT 1;
    SELECT id INTO u_admin FROM users WHERE facility_id = f AND role = 'ADMIN' AND is_active
     ORDER BY (username = 'admin') DESC, created_at LIMIT 1;
    IF u_entry IS NULL OR u_exit IS NULL OR u_admin IS NULL THEN
        RAISE EXCEPTION 'The facility needs an active admin, entry staff and exit staff account. Nothing was changed.';
    END IF;
    SELECT id, username INTO u_super, super_name FROM users WHERE role = 'SUPER_ADMIN' AND is_active ORDER BY created_at LIMIT 1;
    RAISE NOTICE 'Target: % (entry: %, exit: %, admin: %)', f_name,
        (SELECT username FROM users WHERE id = u_entry), (SELECT username FROM users WHERE id = u_exit),
        (SELECT username FROM users WHERE id = u_admin);

    -- 1. Facility profile: a mall; empty contact fields filled in --------------------------------------------------
    UPDATE facilities SET
        facility_type   = 'MALL',
        city            = coalesce(nullif(city, ''), 'Pune'),
        state           = coalesce(nullif(state, ''), 'Maharashtra'),
        postal_code     = coalesce(nullif(postal_code, ''), '411045'),
        contact_phone   = coalesce(nullif(contact_phone, ''), '+91 20 4000 1234'),
        contact_email   = coalesce(nullif(contact_email, ''), 'parking@demomall.example.com'),
        operating_hours = coalesce(nullif(operating_hours, ''), '10 am – 11 pm, all days'),
        description     = coalesce(nullif(description, ''), 'Shopping mall parking across two basements and the ground level, '
                          || 'with EV charging, premium valet, accessible bays near the lifts and a loading dock for deliveries.'),
        floor_count     = coalesce(floor_count, 3),
        updated_at      = now()
     WHERE id = f;

    -- 2. Layout ------------------------------------------------------------------------------------------------------
    n := 0;
    IF NOT EXISTS (SELECT 1 FROM parking_areas WHERE facility_id = f) THEN
        PERFORM pg_temp.demo_area(f, 'Basement B1 · Shoppers', 'SLOT_BASED', NULL, ARRAY['FOUR_WHEELER'], 'B1-', 40, 6, true);
        PERFORM pg_temp.demo_area(f, 'Basement B2 · Cars', 'SLOT_BASED', NULL, ARRAY['FOUR_WHEELER'], 'B2-', 30, 0, false);
        PERFORM pg_temp.demo_area(f, 'Ground · Two-Wheelers', 'CAPACITY_BASED', 120, ARRAY['TWO_WHEELER'], NULL, 0, 0, true);
        PERFORM pg_temp.demo_area(f, 'Loading Dock', 'SLOT_BASED', NULL, ARRAY['COMMERCIAL'], 'LD-', 6, 0, false);
        n := 4;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM parking_areas WHERE facility_id = f AND lower(name) LIKE '%ev charging%') THEN
        PERFORM pg_temp.demo_area(f, 'EV Charging Zone', 'SLOT_BASED', NULL, ARRAY['FOUR_WHEELER'], 'EV-', 8, 8, true);
        n := n + 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM parking_areas WHERE facility_id = f AND lower(name) LIKE '%valet%') THEN
        PERFORM pg_temp.demo_area(f, 'Premium Valet', 'SLOT_BASED', NULL, ARRAY['FOUR_WHEELER'], 'V-', 10, 0, false);
        n := n + 1;
    END IF;
    IF n > 0 THEN RAISE NOTICE 'Layout: % parking areas added', n; END IF;

    SELECT id INTO a_b1 FROM parking_areas WHERE facility_id = f AND (name LIKE 'Basement B1%' OR name LIKE 'Level 1%') ORDER BY name LIMIT 1;
    SELECT id INTO a_b2 FROM parking_areas WHERE facility_id = f AND (name LIKE 'Basement B2%' OR name LIKE 'Level 2%') ORDER BY name LIMIT 1;
    SELECT id INTO a_ev FROM parking_areas WHERE facility_id = f AND lower(name) LIKE '%ev charging%' LIMIT 1;
    SELECT id INTO a_valet FROM parking_areas WHERE facility_id = f AND lower(name) LIKE '%valet%' LIMIT 1;
    SELECT a.id INTO a_any4w FROM parking_areas a JOIN area_vehicle_type_mapping m ON m.area_id = a.id
     WHERE a.facility_id = f AND m.vehicle_category = 'FOUR_WHEELER' AND a.id NOT IN (coalesce(a_ev, f), coalesce(a_valet, f))
       AND a.area_type = 'SLOT_BASED' ORDER BY a.name LIMIT 1;
    a_b1 := coalesce(a_b1, a_any4w);
    a_b2 := coalesce(a_b2, a_b1);
    SELECT a.id INTO a_bikes FROM parking_areas a JOIN area_vehicle_type_mapping m ON m.area_id = a.id
     WHERE a.facility_id = f AND m.vehicle_category = 'TWO_WHEELER' ORDER BY (a.area_type = 'CAPACITY_BASED') DESC LIMIT 1;
    SELECT a.id INTO a_dock FROM parking_areas a JOIN area_vehicle_type_mapping m ON m.area_id = a.id
     WHERE a.facility_id = f AND m.vehicle_category = 'COMMERCIAL' LIMIT 1;

    -- 3. Pricing -----------------------------------------------------------------------------------------------------
    n := 0;
    FOR r IN SELECT * FROM (VALUES ('TWO_WHEELER', false, 10.00, 10.00), ('TWO_WHEELER', true, 10.00, 12.00),
                                   ('FOUR_WHEELER', false, 30.00, 40.00), ('FOUR_WHEELER', true, 30.00, 50.00),
                                   ('COMMERCIAL', false, 60.00, 80.00)) AS t(cat, ev, base, hourly) LOOP
        IF NOT EXISTS (SELECT 1 FROM pricing_rules WHERE facility_id = f AND parking_area_id IS NULL
                         AND vehicle_category = r.cat AND supports_ev = r.ev)
           AND NOT EXISTS (SELECT 1 FROM pricing_rules WHERE facility_id = f AND parking_area_id IS NULL
                         AND vehicle_category = r.cat AND pricing_model = 'HOURLY' AND supports_ev = r.ev) THEN
            INSERT INTO pricing_rules (id, is_active, base_rate, supports_ev, hourly_rate, payment_timing, pricing_model, vehicle_category, parking_area_id, facility_id)
            VALUES (gen_random_uuid(), true, r.base, r.ev, r.hourly, 'PAY_AT_EXIT', 'HOURLY', r.cat, NULL, f);
            n := n + 1;
        END IF;
    END LOOP;
    IF a_valet IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pricing_rules WHERE parking_area_id = a_valet AND vehicle_category = 'FOUR_WHEELER') THEN
        INSERT INTO pricing_rules (id, is_active, base_rate, supports_ev, hourly_rate, payment_timing, pricing_model, vehicle_category, parking_area_id, facility_id)
        VALUES (gen_random_uuid(), true, 200.00, false, NULL, 'PAY_AT_ENTRY', 'FLAT', 'FOUR_WHEELER', a_valet, f);
        n := n + 1;
    END IF;
    IF a_ev IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pricing_rules WHERE parking_area_id = a_ev AND vehicle_category = 'FOUR_WHEELER') THEN
        INSERT INTO pricing_rules (id, is_active, base_rate, supports_ev, hourly_rate, payment_timing, pricing_model, vehicle_category, parking_area_id, facility_id)
        VALUES (gen_random_uuid(), true, 40.00, true, 60.00, 'PAY_AT_EXIT', 'HOURLY', 'FOUR_WHEELER', a_ev, f);
        n := n + 1;
    END IF;
    IF a_b2 IS NOT NULL AND (SELECT name FROM parking_areas WHERE id = a_b2) LIKE 'Basement B2%'
       AND NOT EXISTS (SELECT 1 FROM pricing_rules WHERE parking_area_id = a_b2 AND vehicle_category = 'FOUR_WHEELER') THEN
        rule_id := gen_random_uuid();
        INSERT INTO pricing_rules (id, is_active, base_rate, supports_ev, hourly_rate, payment_timing, pricing_model, vehicle_category, parking_area_id, facility_id)
        VALUES (rule_id, true, 40.00, false, NULL, 'PAY_AT_EXIT', 'SLAB', 'FOUR_WHEELER', a_b2, f);
        INSERT INTO pricing_slabs (id, amount, max_duration_minutes, min_duration_minutes, pricing_rule_id) VALUES
            (gen_random_uuid(), 40.00, 120, 0, rule_id), (gen_random_uuid(), 80.00, 240, 120, rule_id),
            (gen_random_uuid(), 120.00, 480, 240, rule_id), (gen_random_uuid(), 250.00, NULL, 480, rule_id);
        n := n + 1;
    END IF;
    IF n > 0 THEN RAISE NOTICE 'Pricing: % rules added', n; END IF;

    -- 4. Features and where they are -------------------------------------------------------------------------------
    n := 0;
    IF NOT EXISTS (SELECT 1 FROM parking_features WHERE facility_id = f AND lower(feature_name) = 'ev charging') THEN
        feat := gen_random_uuid();
        INSERT INTO parking_features (id, category, description, feature_name, status, updated_at, facility_id)
        VALUES (feat, 'EV_CHARGING', 'Fast and slow chargers for electric cars and bikes.', 'EV Charging', 'ACTIVE', now(), f);
        INSERT INTO feature_locations (id, attributes_json, floor_level, identifier, slot_reference, sort_order, status, zone, area_id, feature_id) VALUES
            (gen_random_uuid(), '{"connectorType":"CCS2","powerKw":60}', 'Basement 1', 'EV-01', 'EV-01', 0, 'AVAILABLE', 'EV Charging Zone', coalesce(a_ev, a_b1), feat),
            (gen_random_uuid(), '{"connectorType":"CCS2","powerKw":30}', 'Basement 1', 'EV-02', 'EV-02', 1, 'IN_USE', 'EV Charging Zone', coalesce(a_ev, a_b1), feat),
            (gen_random_uuid(), '{"connectorType":"TYPE_2","powerKw":22}', 'Basement 1', 'EV-03', 'EV-03', 2, 'AVAILABLE', 'EV Charging Zone', coalesce(a_ev, a_b1), feat),
            (gen_random_uuid(), '{"connectorType":"TYPE_2","powerKw":7.4}', 'Basement 1', 'EV-04', 'EV-04', 3, 'OUT_OF_SERVICE', 'EV Charging Zone', coalesce(a_ev, a_b1), feat);
        IF a_bikes IS NOT NULL THEN
            INSERT INTO feature_locations (id, attributes_json, floor_level, identifier, sort_order, status, zone, area_id, feature_id)
            VALUES (gen_random_uuid(), '{"connectorType":"BHARAT_AC001","powerKw":3.3}', 'Ground', 'EV-B1', 4, 'AVAILABLE', 'Two-wheeler bay, north wall', a_bikes, feat);
        END IF;
        IF a_ev IS NOT NULL THEN INSERT INTO area_feature_mapping (area_id, feature_id) VALUES (a_ev, feat); END IF;
        n := n + 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM parking_features WHERE facility_id = f AND lower(feature_name) = 'accessible parking') THEN
        feat := gen_random_uuid();
        INSERT INTO parking_features (id, category, description, feature_name, status, updated_at, facility_id)
        VALUES (feat, 'ACCESSIBLE_PARKING', 'Wide bays next to the lift lobby, nearest to the mall entrance.', 'Accessible Parking', 'ACTIVE', now(), f);
        INSERT INTO feature_locations (id, attributes_json, description, floor_level, identifier, sort_order, status, zone, area_id, feature_id) VALUES
            (gen_random_uuid(), '{"spaces":2,"nearElevator":true}', 'Two bays beside Lift A', 'Basement 1', 'ACC-B1', 0, 'AVAILABLE', 'Lift lobby A', a_b1, feat),
            (gen_random_uuid(), '{"spaces":2,"nearElevator":true}', NULL, 'Basement 2', 'ACC-B2', 1, 'AVAILABLE', 'Lift lobby B', a_b2, feat);
        IF a_b1 IS NOT NULL THEN INSERT INTO area_feature_mapping (area_id, feature_id) VALUES (a_b1, feat); END IF;
        n := n + 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM parking_features WHERE facility_id = f AND lower(feature_name) = 'covered parking') THEN
        feat := gen_random_uuid();
        INSERT INTO parking_features (id, category, description, feature_name, status, updated_at, facility_id)
        VALUES (feat, 'COVERED_PARKING', 'Both basements are covered and protected from sun and rain.', 'Covered Parking', 'ACTIVE', now(), f);
        INSERT INTO feature_locations (id, attributes_json, floor_level, sort_order, status, zone, area_id, feature_id)
        VALUES (gen_random_uuid(), '{"clearanceHeightM":2.2}', 'Basement 2', 0, 'AVAILABLE', 'Entire level', a_b2, feat);
        IF a_b2 IS NOT NULL AND a_b2 IS DISTINCT FROM a_b1 THEN INSERT INTO area_feature_mapping (area_id, feature_id) VALUES (a_b2, feat); END IF;
        n := n + 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM parking_features WHERE facility_id = f AND lower(feature_name) = 'cctv surveillance') THEN
        feat := gen_random_uuid();
        INSERT INTO parking_features (id, category, description, feature_name, status, updated_at, facility_id)
        VALUES (feat, 'SECURITY_CAMERA', '24×7 recorded camera coverage.', 'CCTV Surveillance', 'ACTIVE', now(), f);
        INSERT INTO feature_locations (id, attributes_json, floor_level, identifier, sort_order, status, zone, area_id, feature_id) VALUES
            (gen_random_uuid(), '{"coverage":"Entry ramp and boom barrier","recording24x7":true}', 'Ground', 'CAM-01', 0, 'AVAILABLE', 'Entry ramp', NULL, feat),
            (gen_random_uuid(), '{"coverage":"Shopper bays","recording24x7":true}', 'Basement 1', 'CAM-02', 1, 'AVAILABLE', 'Centre aisle', a_b1, feat),
            (gen_random_uuid(), '{"coverage":"Basement 2 deck","recording24x7":true}', 'Basement 2', 'CAM-03', 2, 'AVAILABLE', 'Centre aisle', a_b2, feat),
            (gen_random_uuid(), '{"coverage":"Exit lane","recording24x7":true}', 'Ground', 'CAM-04', 3, 'OUT_OF_SERVICE', 'Exit gate', NULL, feat);
        n := n + 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM parking_features WHERE facility_id = f AND lower(feature_name) = 'mall lifts') THEN
        feat := gen_random_uuid();
        INSERT INTO parking_features (id, category, description, feature_name, status, updated_at, facility_id)
        VALUES (feat, 'ELEVATOR', 'Lifts from the parking levels to every shopping floor.', 'Mall Lifts', 'ACTIVE', now(), f);
        INSERT INTO feature_locations (id, attributes_json, description, floor_level, identifier, sort_order, status, zone, area_id, feature_id) VALUES
            (gen_random_uuid(), '{"capacityPersons":13}', 'Goes to the food court on level 3', 'Basement 1', 'LIFT-A', 0, 'AVAILABLE', 'Lift lobby A', a_b1, feat),
            (gen_random_uuid(), '{"capacityPersons":13}', NULL, 'Basement 2', 'LIFT-B', 1, 'IN_USE', 'Lift lobby B', a_b2, feat);
        n := n + 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM parking_features WHERE facility_id = f AND lower(feature_name) = 'restrooms') THEN
        feat := gen_random_uuid();
        INSERT INTO parking_features (id, category, feature_name, status, updated_at, facility_id)
        VALUES (feat, 'RESTROOM', 'Restrooms', 'ACTIVE', now(), f);
        INSERT INTO feature_locations (id, attributes_json, description, floor_level, sort_order, status, zone, area_id, feature_id)
        VALUES (gen_random_uuid(), '{"accessible":true}', 'Next to the lifts', 'Basement 1', 0, 'AVAILABLE', 'Lift lobby A', a_b1, feat);
        n := n + 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM parking_features WHERE facility_id = f AND lower(feature_name) = 'car wash') THEN
        feat := gen_random_uuid();
        INSERT INTO parking_features (id, category, description, feature_name, status, updated_at, facility_id)
        VALUES (feat, 'CAR_WASH', 'Exterior wash while you shop; pay at the wash bay.', 'Car Wash', 'ACTIVE', now(), f);
        INSERT INTO feature_locations (id, attributes_json, floor_level, identifier, sort_order, status, zone, area_id, feature_id)
        VALUES (gen_random_uuid(), '{"hours":"10 am – 9 pm"}', 'Basement 2', 'WASH-1', 0, 'AVAILABLE', 'Near exit ramp', a_b2, feat);
        n := n + 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM parking_features WHERE facility_id = f AND lower(feature_name) = 'valet service') THEN
        feat := gen_random_uuid();
        INSERT INTO parking_features (id, category, description, feature_name, status, updated_at, facility_id)
        VALUES (feat, 'VALET', 'Drop your car at the main entrance; collect it at the valet desk.', 'Valet Service', 'ACTIVE', now(), f);
        INSERT INTO feature_locations (id, attributes_json, floor_level, identifier, sort_order, status, zone, area_id, feature_id)
        VALUES (gen_random_uuid(), '{"hours":"11 am – 11 pm"}', 'Ground', 'VALET-1', 0, 'AVAILABLE', 'Main entrance porch', a_valet, feat);
        IF a_valet IS NOT NULL THEN INSERT INTO area_feature_mapping (area_id, feature_id) VALUES (a_valet, feat); END IF;
        n := n + 1;
    END IF;
    IF n > 0 THEN
        RAISE NOTICE 'Features: % added', n;
        PERFORM pg_temp.demo_audit(f, u_admin, 'FEATURE_CREATED', NULL, n || ' mall features added with their locations', now() - interval '3 days');
    END IF;

    -- 5. Two blocked bays with reasons, and one reopened (status history) --------------------------------------
    IF NOT EXISTS (SELECT 1 FROM parking_slots s JOIN parking_areas a ON a.id = s.area_id WHERE a.facility_id = f AND s.status = 'BLOCKED')
       AND a_b2 IS NOT NULL THEN
        n := 0;
        FOR r IN SELECT s.id, s.slot_number FROM parking_slots s WHERE s.area_id = a_b2 AND s.status = 'AVAILABLE'
                  ORDER BY s.slot_number DESC LIMIT 3 LOOP
            n := n + 1;
            entry := now() - make_interval(hours => 30 + n * 20);
            msg := (ARRAY['Water seepage from ceiling — under repair', 'Reserved for mall event stage setup', 'Floor marking repainted'])[n];
            INSERT INTO parking_slot_status_history (id, changed_at, new_status, previous_status, reason, changed_by_user_id, slot_id)
            VALUES (gen_random_uuid(), entry, 'BLOCKED', 'AVAILABLE', msg, u_admin, r.id);
            PERFORM pg_temp.demo_audit(f, u_admin, 'SLOT_BLOCKED', r.id,
                'Parking slot ' || r.slot_number || ' status changed to BLOCKED (Reason: ' || msg || ')', entry);
            IF n < 3 THEN
                UPDATE parking_slots SET status = 'BLOCKED', blocked_reason = msg WHERE id = r.id;
            ELSE
                INSERT INTO parking_slot_status_history (id, changed_at, new_status, previous_status, reason, changed_by_user_id, slot_id)
                VALUES (gen_random_uuid(), entry + interval '6 hours', 'AVAILABLE', 'BLOCKED', 'Work completed', u_admin, r.id);
                PERFORM pg_temp.demo_audit(f, u_admin, 'STATUS_CHANGED', r.id,
                    'Parking slot ' || r.slot_number || ' status changed to AVAILABLE', entry + interval '6 hours');
            END IF;
        END LOOP;
        IF n > 0 THEN RAISE NOTICE 'Bays: 2 blocked with reasons, 1 reopened'; END IF;
    END IF;

    -- 6. Payment methods (cash, card, UPI). Bank transfer is enabled in the app because its account number is encrypted.
    IF NOT EXISTS (SELECT 1 FROM facility_payment_methods WHERE facility_id = f AND payment_method = 'UPI') THEN
        INSERT INTO facility_payment_methods (id, account_holder_name, display_label, enabled, instructions, payment_method, updated_at, upi_id, facility_id, updated_by_user_id)
        VALUES (gen_random_uuid(), 'ParkAssist Demo Mall', 'UPI / QR', true, 'Scan the QR at the counter or pay to the UPI ID shown.',
                'UPI', now(), 'parkassistmall@okhdfcbank', f, u_admin);
        PERFORM pg_temp.demo_audit(f, u_admin, 'PAYMENT_CONFIG_UPDATED', NULL, 'UPI / QR settings updated: enabled', now() - interval '20 days');
        RAISE NOTICE 'Payments: UPI enabled (parkassistmall@okhdfcbank)';
    ELSE
        UPDATE facility_payment_methods SET enabled = true, upi_id = coalesce(nullif(upi_id, ''), 'parkassistmall@okhdfcbank'), updated_at = now()
         WHERE facility_id = f AND payment_method = 'UPI' AND (NOT enabled OR coalesce(upi_id, '') = '');
    END IF;
    UPDATE facility_payment_methods SET enabled = true, updated_at = now()
     WHERE facility_id = f AND payment_method IN ('CASH', 'CARD') AND NOT enabled;

    -- 7. History: about 90 days of visits (only if the facility has no demo history yet) ------------------------
    IF NOT EXISTS (SELECT 1 FROM parking_sessions s JOIN tickets t ON t.id = s.ticket_id WHERE s.facility_id = f AND t.ticket_number LIKE 'DM-%') THEN
        msg := pg_temp.demo_history(f, u_entry, u_exit, u_admin, 90, zone);
        RAISE NOTICE 'History: %', msg;
    ELSE
        RAISE NOTICE 'History: already present, kept as is';
    END IF;

    -- 8. Today's activity (topped up on every run so today's figures are never empty) -------------------------
    SELECT count(*) INTO n FROM parking_sessions WHERE facility_id = f AND status = 'COMPLETED'
       AND exit_time >= ((now() AT TIME ZONE zone)::date)::timestamp AT TIME ZONE zone;
    IF n < 20 THEN
        entry := (((now() AT TIME ZONE zone)::date) + time '10:00') AT TIME ZONE zone;
        IF entry > now() - interval '1 hour' THEN entry := now() - interval '7 hours'; END IF;
        n := 0;
        FOR i IN 1..24 LOOP
            slot := NULL;
            sid := NULL;
            leave := entry + make_interval(secs => floor(random() * greatest(3600, extract(epoch FROM (now() - interval '40 minutes' - entry))))::int);
            SELECT s.id INTO slot FROM parking_slots s WHERE s.area_id = a_b1 ORDER BY random() LIMIT 1;
            sid := pg_temp.demo_session(f, a_b1, slot, 'FOUR_WHEELER', false, pg_temp.demo_plate(), leave, u_entry);
            charge := pg_temp.demo_complete(sid, least(leave + make_interval(mins => 20 + floor(random() * 140)::int), now() - interval '5 minutes'),
                                             u_exit, u_entry, u_admin, false);
            SELECT t.ticket_number INTO ticket FROM parking_sessions ps JOIN tickets t ON t.id = ps.ticket_id WHERE ps.id = sid;
            PERFORM pg_temp.demo_audit(f, u_entry, 'TICKET_ISSUED', slot, 'Ticket ' || ticket || ' issued', leave);
            PERFORM pg_temp.demo_audit(f, u_exit, 'EXIT_COMPLETED', slot, 'Ticket ' || ticket || ' exited; charge ₹' || charge || ', paid ₹' || charge,
                                       (SELECT exit_time FROM parking_sessions WHERE id = sid));
            n := n + 1;
        END LOOP;
        RAISE NOTICE 'Today: % completed visits added', n;
    END IF;

    -- 9. Eight demo vehicles parked right now (re-parked on each run if they have left) -------------------------
    n := 0;
    FOR demo IN SELECT * FROM (VALUES
            ('MH12DE1001', 'FOUR_WHEELER', false, a_b1, 130, 'NORMAL'),
            ('MH12EV1002', 'FOUR_WHEELER', true, coalesce(a_ev, a_b1), 185, 'NORMAL'),
            ('MH12VP1003', 'FOUR_WHEELER', false, coalesce(a_valet, a_b1), 95, 'PREPAID'),
            ('MH12LS1004', 'FOUR_WHEELER', false, a_b2, 27 * 60, 'NORMAL'),
            ('MH14TW1005', 'TWO_WHEELER', false, a_bikes, 45, 'NORMAL'),
            ('MH12BT1006', 'FOUR_WHEELER', false, a_b1, 125, 'TRANSFER_OK'),
            ('MH12BT1007', 'FOUR_WHEELER', false, a_b1, 70, 'TRANSFER_BAD'),
            ('MH04CV1008', 'COMMERCIAL', false, a_dock, 240, 'NORMAL')) AS t(plate, cat, ev, area, mins, scenario) LOOP
        CONTINUE WHEN demo.area IS NULL;
        CONTINUE WHEN EXISTS (SELECT 1 FROM parking_sessions s JOIN vehicles v ON v.id = s.vehicle_id
                               WHERE s.facility_id = f AND s.status = 'ACTIVE'
                                 AND upper(replace(replace(v.license_plate, ' ', ''), '-', '')) = demo.plate);
        slot := NULL;
        IF (SELECT area_type FROM parking_areas WHERE id = demo.area) = 'SLOT_BASED' THEN
            SELECT s.id INTO slot FROM parking_slots s WHERE s.area_id = demo.area AND s.status = 'AVAILABLE'
               AND (NOT demo.ev OR s.supports_ev) ORDER BY s.slot_number LIMIT 1;
            CONTINUE WHEN slot IS NULL;
            UPDATE parking_slots SET status = 'OCCUPIED' WHERE id = slot;
        ELSE
            CONTINUE WHEN (SELECT current_occupancy >= max_capacity FROM parking_areas WHERE id = demo.area);
            UPDATE parking_areas SET current_occupancy = current_occupancy + 1 WHERE id = demo.area;
        END IF;
        entry := now() - make_interval(mins => demo.mins);
        sid := pg_temp.demo_session(f, demo.area, slot, demo.cat, demo.ev, demo.plate, entry, u_entry);
        SELECT t.ticket_number INTO ticket FROM parking_sessions ps JOIN tickets t ON t.id = ps.ticket_id WHERE ps.id = sid;
        PERFORM pg_temp.demo_audit(f, u_entry, 'TICKET_ISSUED', slot, 'Ticket ' || ticket || ' issued to ' || demo.plate, entry);
        IF demo.scenario = 'PREPAID' THEN
            charge := pg_temp.demo_price(f, demo.area, demo.cat, false, 1);
            INSERT INTO payments (id, amount, payment_method, payment_status, payment_time, recorded_by_user_id, session_id)
            VALUES (gen_random_uuid(), charge, 'CASH', 'COMPLETED', entry + interval '40 seconds', u_entry, sid);
            PERFORM pg_temp.demo_audit(f, u_entry, 'PAYMENT_RECORDED', slot, 'Entry fee ₹' || charge || ' collected in cash for ticket ' || ticket,
                                       entry + interval '40 seconds');
        ELSIF demo.scenario IN ('TRANSFER_OK', 'TRANSFER_BAD') THEN
            charge := pg_temp.demo_price(f, demo.area, demo.cat, false, demo.mins);
            INSERT INTO payments (id, amount, payment_method, payment_status, payment_time, transaction_reference, recorded_by_user_id, session_id)
            VALUES (gen_random_uuid(), charge, 'BANK_TRANSFER', 'PENDING', now() - make_interval(mins => 4 + floor(random() * 8)::int),
                    CASE WHEN demo.scenario = 'TRANSFER_OK' THEN 'DMUTR600601' ELSE 'DMUTR600702' END, u_exit, sid);
            PERFORM pg_temp.demo_audit(f, u_exit, 'PAYMENT_PENDING', slot, 'Bank transfer ₹' || charge || ' recorded for ticket ' || ticket
                                       || '; awaiting verification', now() - interval '5 minutes');
        END IF;
        n := n + 1;
    END LOOP;
    IF n > 0 THEN RAISE NOTICE 'Demo vehicles: % parked', n; END IF;

    -- 10. Audit trail for recent history (once) --------------------------------------------------------------------
    IF NOT EXISTS (SELECT 1 FROM audit_logs WHERE facility_id = f AND action_type = 'EXIT_OVERRIDE' AND notes LIKE '%DM-%') THEN
        FOR r IN SELECT t.ticket_number, s.exit_time, s.waived_amount, s.exit_override_reason, s.slot_id
                   FROM parking_sessions s JOIN tickets t ON t.id = s.ticket_id
                  WHERE s.facility_id = f AND s.waived_amount > 0 AND t.ticket_number LIKE 'DM-%'
                  ORDER BY s.exit_time DESC LIMIT 6 LOOP
            PERFORM pg_temp.demo_audit(f, u_admin, 'EXIT_OVERRIDE', r.slot_id, 'Exit authorised for ticket ' || r.ticket_number || ' with ₹'
                || r.waived_amount || ' unpaid. Reason: ' || r.exit_override_reason, r.exit_time - interval '20 seconds');
        END LOOP;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM audit_logs WHERE facility_id = f AND action_type = 'PAYMENT_VERIFIED' AND notes LIKE '%DM-%') THEN
        FOR r IN SELECT p.amount, p.transaction_reference, p.verified_at, t.ticket_number, s.slot_id
                   FROM payments p JOIN parking_sessions s ON s.id = p.session_id JOIN tickets t ON t.id = s.ticket_id
                  WHERE s.facility_id = f AND p.payment_method = 'BANK_TRANSFER' AND p.payment_status = 'COMPLETED'
                    AND p.verified_at IS NOT NULL AND t.ticket_number LIKE 'DM-%'
                  ORDER BY p.payment_time DESC LIMIT 6 LOOP
            PERFORM pg_temp.demo_audit(f, u_exit, 'PAYMENT_VERIFIED', r.slot_id, 'Bank transfer ₹' || r.amount || ' (ref '
                || r.transaction_reference || ') verified for ticket ' || r.ticket_number, r.verified_at);
        END LOOP;
    END IF;

    -- 11. Super Admin screens: more malls, registrations, invitations ------------------------------------------
    IF NOT EXISTS (SELECT 1 FROM facilities WHERE name = 'Riverside Mall Parking') THEN
        FOR mall IN SELECT * FROM (VALUES
                (1, 'Riverside Mall Parking', 'Pune', '411014', 'Neha Kulkarni', 'riverside'),
                (2, 'Skyline Plaza Mall Parking', 'Mumbai', '400070', 'Arjun Mehta', 'skyline'),
                (3, 'Lakeview Mall Parking', 'Nagpur', '440010', 'Pooja Deshmukh', 'lakeview')) AS t(no, name, city, postal, admin_name, key) LOOP
            new_facility := gen_random_uuid();
            INSERT INTO facilities (id, address, city, facility_code, contact_email, contact_phone, created_at, declared_capacity, description,
                                    facility_type, floor_count, hold_timeout_seconds, name, operating_hours, postal_code, registration_source,
                                    state, status, updated_at)
            VALUES (new_facility, 'Mall Road, ' || mall.city, mall.city, 'FAC-' || lpad(nextval('facility_code_seq')::text, 5, '0'),
                    'parking@' || mall.key || '.example.com', '+91 22 4000 10' || mall.no || '0', now() - make_interval(days => 40 - mall.no * 5),
                    170, 'Demo mall parking facility.', 'MALL', 2, 120, mall.name, '10 am – 11 pm, all days', mall.postal, 'SUPER_ADMIN',
                    'Maharashtra', 'ACTIVE', now());
            PERFORM pg_temp.demo_area(new_facility, 'Basement · Cars', 'SLOT_BASED', NULL, ARRAY['FOUR_WHEELER'], 'C-', 40, 4, true);
            PERFORM pg_temp.demo_area(new_facility, 'Ground · Two-Wheelers', 'CAPACITY_BASED', 80, ARRAY['TWO_WHEELER'], NULL, 0, 0, false);
            PERFORM pg_temp.demo_area(new_facility, 'Service Bay', 'SLOT_BASED', NULL, ARRAY['COMMERCIAL'], 'S-', 4, 0, false);
            INSERT INTO pricing_rules (id, is_active, base_rate, supports_ev, hourly_rate, payment_timing, pricing_model, vehicle_category, parking_area_id, facility_id) VALUES
                (gen_random_uuid(), true, 10.00, false, 10.00, 'PAY_AT_EXIT', 'HOURLY', 'TWO_WHEELER', NULL, new_facility),
                (gen_random_uuid(), true, 20.00 + mall.no * 5, false, 30.00 + mall.no * 5, 'PAY_AT_EXIT', 'HOURLY', 'FOUR_WHEELER', NULL, new_facility),
                (gen_random_uuid(), true, 50.00, false, 60.00, 'PAY_AT_EXIT', 'HOURLY', 'COMMERCIAL', NULL, new_facility);
            new_admin := NULL;
            IF NOT EXISTS (SELECT 1 FROM users WHERE username = mall.key || '.admin') THEN
                new_admin := gen_random_uuid();
                INSERT INTO users (id, is_active, created_at, mfa_enabled, name, password_hash, role, username, facility_id)
                VALUES (new_admin, true, now() - make_interval(days => 40 - mall.no * 5), false, mall.admin_name, demo_hash, 'ADMIN', mall.key || '.admin', new_facility);
                INSERT INTO facility_admin_assignments (id, assigned_at, assigned_by_user_id, facility_id, user_id)
                VALUES (gen_random_uuid(), now(), u_super, new_facility, new_admin);
            END IF;
            -- Operators for the history (inactive: they cannot sign in).
            e_staff := gen_random_uuid();
            x_staff := gen_random_uuid();
            INSERT INTO users (id, is_active, created_at, mfa_enabled, name, password_hash, role, shift_zone, username, facility_id) VALUES
                (e_staff, false, now(), false, 'Gate Operator (entry)', demo_hash, 'STAFF_ENTRY', 'Entry Gate', mall.key || '.entry.' || substr(md5(random()::text), 1, 4), new_facility),
                (x_staff, false, now(), false, 'Gate Operator (exit)', demo_hash, 'STAFF_EXIT', 'Exit Gate', mall.key || '.exit.' || substr(md5(random()::text), 1, 4), new_facility);
            msg := pg_temp.demo_history(new_facility, e_staff, x_staff, coalesce(new_admin, u_admin), 30, zone);
            INSERT INTO platform_audit_logs (id, action, actor_role, actor_user_id, actor_username, created_at, details, entity_id, entity_type, facility_id, facility_name, outcome)
            VALUES (gen_random_uuid(), 'FACILITY_REGISTERED', CASE WHEN u_super IS NULL THEN NULL ELSE 'SUPER_ADMIN' END, u_super,
                    coalesce(super_name, 'system'), now(), 'name=' || mall.name, new_facility::text, 'FACILITY', new_facility, mall.name, 'SUCCESS');
            IF new_admin IS NOT NULL THEN
                INSERT INTO platform_audit_logs (id, action, actor_role, actor_user_id, actor_username, created_at, details, entity_id, entity_type, facility_id, facility_name, outcome)
                VALUES (gen_random_uuid(), 'FACILITY_ADMIN_CREATED', CASE WHEN u_super IS NULL THEN NULL ELSE 'SUPER_ADMIN' END, u_super,
                        coalesce(super_name, 'system'), now(), 'username=' || mall.key || '.admin', new_admin::text, 'USER', new_facility, mall.name, 'SUCCESS');
            END IF;
            IF mall.no = 2 THEN
                -- The existing "admin" also manages Skyline Plaza (shows the facility switcher).
                INSERT INTO facility_admin_assignments (id, assigned_at, assigned_by_user_id, facility_id, user_id)
                SELECT gen_random_uuid(), now(), u_super, new_facility, u_admin
                 WHERE NOT EXISTS (SELECT 1 FROM facility_admin_assignments WHERE user_id = u_admin AND facility_id = new_facility);
            END IF;
            IF mall.no = 3 THEN
                UPDATE facilities SET status = 'SUSPENDED', status_reason = 'Annual fire-safety audit pending; reopening after inspection.',
                       status_changed_at = now() - interval '2 days' WHERE id = new_facility;
                INSERT INTO platform_audit_logs (id, action, actor_role, actor_user_id, actor_username, created_at, details, entity_id, entity_type, facility_id, facility_name, outcome)
                VALUES (gen_random_uuid(), 'FACILITY_STATUS_CHANGED', CASE WHEN u_super IS NULL THEN NULL ELSE 'SUPER_ADMIN' END, u_super,
                        coalesce(super_name, 'system'), now(), 'from=ACTIVE; to=SUSPENDED; reason=Annual fire-safety audit pending',
                        new_facility::text, 'FACILITY', new_facility, mall.name, 'SUCCESS');
            END IF;
            RAISE NOTICE 'Super Admin: % added (%)', mall.name, msg;
        END LOOP;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM invitations WHERE code = 'PA-DEMO-GALAXY') THEN
        inv_galaxy := gen_random_uuid(); inv_orchid := gen_random_uuid(); inv_harbour := gen_random_uuid();
        inv_expired := gen_random_uuid(); inv_revoked := gen_random_uuid();
        INSERT INTO invitations (id, is_active, code, created_at, created_by, expires_at, intended_for, max_uses, requires_approval, role, use_count, used_at, used_by,
                                 revoked_at, revoked_by, created_by_user_id) VALUES
            (inv_galaxy, true, 'PA-DEMO-GALAXY', now() - interval '1 day', coalesce(super_name, 'system'), now() + interval '7 days', 'Galaxy Mall, Aurangabad', 1, true, 'ADMIN', 0, NULL, NULL, NULL, NULL, u_super),
            (inv_orchid, true, 'PA-DEMO-ORCHID', now() - interval '2 days', coalesce(super_name, 'system'), now() + interval '2 days', 'Orchid Mall, Nashik', 1, true, 'ADMIN', 1, now() - interval '20 hours', 'orchid.admin', NULL, NULL, u_super),
            (inv_harbour, true, 'PA-DEMO-HARBOUR', now() - interval '3 days', coalesce(super_name, 'system'), now() + interval '5 days', 'Harbour Point Mall, Thane', 3, true, 'ADMIN', 1, now() - interval '5 hours', 'harbour.admin', NULL, NULL, u_super),
            (inv_expired, true, 'PA-DEMO-EXPIRED', now() - interval '10 days', coalesce(super_name, 'system'), now() - interval '3 days', 'Sunrise Mall, Kolhapur', 1, true, 'ADMIN', 0, NULL, NULL, NULL, NULL, u_super),
            (inv_revoked, false, 'PA-DEMO-REVOKED', now() - interval '4 days', coalesce(super_name, 'system'), now() + interval '4 days', 'Metro Junction Mall, Pune', 1, true, 'ADMIN', 0, NULL, NULL, now() - interval '1 day', coalesce(super_name, 'system'), u_super);
        INSERT INTO platform_audit_logs (id, action, actor_role, actor_user_id, actor_username, created_at, details, entity_id, entity_type, outcome)
        SELECT gen_random_uuid(), 'INVITATION_CREATED', CASE WHEN u_super IS NULL THEN NULL ELSE 'SUPER_ADMIN' END, u_super, coalesce(super_name, 'system'),
               i.created_at, 'intendedFor=' || i.intended_for || '; maxUses=' || i.max_uses, i.id::text, 'INVITATION', 'SUCCESS'
          FROM invitations i WHERE i.code LIKE 'PA-DEMO-%';
        INSERT INTO platform_audit_logs (id, action, actor_role, actor_user_id, actor_username, created_at, details, entity_id, entity_type, outcome)
        VALUES (gen_random_uuid(), 'INVITATION_REVOKED', CASE WHEN u_super IS NULL THEN NULL ELSE 'SUPER_ADMIN' END, u_super, coalesce(super_name, 'system'),
                now() - interval '1 day', 'intendedFor=Metro Junction Mall, Pune', inv_revoked::text, 'INVITATION', 'SUCCESS');

        IF NOT EXISTS (SELECT 1 FROM users WHERE username = 'orchid.admin') THEN
            req := gen_random_uuid();
            INSERT INTO facility_registration_requests (id, address, admin_name, admin_password_hash, admin_username, city, contact_email, contact_phone,
                declared_capacity, description, facility_name, facility_type, floor_count, hold_timeout_seconds, operating_hours, postal_code, source, state,
                status, submitted_at, invitation_id)
            VALUES (req, 'College Road, Nashik', 'Rahul Patil', demo_hash, 'orchid.admin', 'Nashik', 'orchid@mall.example.com', '+91 98200 11223',
                    180, 'Shopping mall parking.', 'Orchid Mall Parking', 'MALL', 2, 120, '10 am – 10 pm', '422005', 'INVITATION', 'Maharashtra',
                    'PENDING', now() - interval '20 hours', inv_orchid);
            INSERT INTO platform_audit_logs (id, action, actor_username, created_at, details, entity_id, entity_type, outcome)
            VALUES (gen_random_uuid(), 'REGISTRATION_SUBMITTED', 'orchid.admin', now() - interval '20 hours', 'facility=Orchid Mall Parking', req::text, 'REGISTRATION', 'SUCCESS');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM users WHERE username = 'harbour.admin') THEN
            req := gen_random_uuid();
            INSERT INTO facility_registration_requests (id, address, admin_name, admin_password_hash, admin_username, city, contact_email, contact_phone,
                declared_capacity, description, facility_name, facility_type, floor_count, hold_timeout_seconds, operating_hours, postal_code, source, state,
                status, submitted_at, invitation_id)
            VALUES (req, 'Ghodbunder Road, Thane', 'Sneha Joshi', demo_hash, 'harbour.admin', 'Thane', 'harbour@mall.example.com', '+91 98200 44556',
                    320, 'Shopping mall parking.', 'Harbour Point Mall Parking', 'MALL', 2, 120, '10 am – 10 pm', '400615', 'INVITATION', 'Maharashtra',
                    'PENDING', now() - interval '5 hours', inv_harbour);
            INSERT INTO platform_audit_logs (id, action, actor_username, created_at, details, entity_id, entity_type, outcome)
            VALUES (gen_random_uuid(), 'REGISTRATION_SUBMITTED', 'harbour.admin', now() - interval '5 hours', 'facility=Harbour Point Mall Parking', req::text, 'REGISTRATION', 'SUCCESS');
        END IF;
        req := gen_random_uuid();
        INSERT INTO facility_registration_requests (id, address, admin_name, admin_password_hash, admin_username, city, contact_email, contact_phone,
            declared_capacity, description, facility_name, facility_type, floor_count, hold_timeout_seconds, operating_hours, postal_code, source, state,
            status, submitted_at, reviewed_at, review_note, reviewed_by_user_id)
        VALUES (req, 'Station Road, Solapur', 'Vikram Shinde', NULL, 'citycentre.admin', 'Solapur', 'citycentre@mall.example.com', '+91 98200 77889',
                90, 'Shopping mall parking.', 'City Centre Parking', 'MALL', 1, 120, '10 am – 10 pm', '413001', 'INVITATION', 'Maharashtra',
                'REJECTED', now() - interval '6 days', now() - interval '5 days',
                'Documents incomplete: occupancy certificate missing. Please apply again with the certificate.', u_super);
        INSERT INTO platform_audit_logs (id, action, actor_role, actor_user_id, actor_username, created_at, details, entity_id, entity_type, outcome)
        VALUES (gen_random_uuid(), 'REGISTRATION_REJECTED', CASE WHEN u_super IS NULL THEN NULL ELSE 'SUPER_ADMIN' END, u_super, coalesce(super_name, 'system'),
                now() - interval '5 days', 'facility=City Centre Parking', req::text, 'REGISTRATION', 'SUCCESS');
        RAISE NOTICE 'Super Admin: 5 invitation codes, 2 pending registrations, 1 rejected';
    END IF;
END $$;

COMMIT;

-- ---------------------------------------------------------------------------------------------------------------------
-- Summary
-- ---------------------------------------------------------------------------------------------------------------------
\echo ''
\echo 'Demo vehicles parked now (look them up at the exit desk):'
\echo '  MH12DE1001 normal exit      | MH12EV1002 electric vehicle  | MH12VP1003 prepaid valet (Rs 200 paid at entry)'
\echo '  MH12LS1004 parked overnight (admin override exit)        | MH14TW1005 two-wheeler | MH04CV1008 commercial'
\echo '  MH12BT1006 bank transfer DMUTR600601 to VERIFY           | MH12BT1007 bank transfer DMUTR600702 to REJECT'
\echo 'Invitation code for a live registration: PA-DEMO-GALAXY'
\echo 'To accept bank transfers at the exit desk, enable "Bank transfer" once in Admin > Payments (your account number is stored encrypted by the app).'
\echo ''
SELECT f.name AS facility, f.status,
       (SELECT count(*) FROM parking_sessions s WHERE s.facility_id = f.id) AS visits,
       (SELECT count(*) FROM parking_sessions s WHERE s.facility_id = f.id AND s.status = 'ACTIVE') AS parked_now
  FROM facilities f ORDER BY f.facility_code;
