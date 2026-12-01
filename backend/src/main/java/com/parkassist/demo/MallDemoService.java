package com.parkassist.demo;

import com.parkassist.audit.entity.AuditActionType;
import com.parkassist.audit.entity.AuditLog;
import com.parkassist.audit.repository.AuditLogRepository;
import com.parkassist.auth.entity.Invitation;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.InvitationRepository;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.facility.dto.FacilityDetails;
import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.entity.FacilityStatus;
import com.parkassist.facility.entity.FacilityType;
import com.parkassist.facility.entity.RegistrationSource;
import com.parkassist.facility.repository.FacilityRepository;
import com.parkassist.facility.service.FacilityProvisioningService;
import com.parkassist.parking.entity.FeatureCategory;
import com.parkassist.parking.entity.FeatureLocation;
import com.parkassist.parking.entity.FeatureLocationStatus;
import com.parkassist.parking.entity.FeatureStatus;
import com.parkassist.parking.entity.ParkingArea;
import com.parkassist.parking.entity.ParkingAreaStatus;
import com.parkassist.parking.entity.ParkingAreaType;
import com.parkassist.parking.entity.ParkingFeature;
import com.parkassist.parking.entity.ParkingSession;
import com.parkassist.parking.entity.ParkingSlot;
import com.parkassist.parking.entity.ParkingSlotStatus;
import com.parkassist.parking.entity.ParkingSlotStatusHistory;
import com.parkassist.parking.entity.Vehicle;
import com.parkassist.parking.entity.VehicleCategory;
import com.parkassist.parking.repository.ParkingAreaRepository;
import com.parkassist.parking.repository.ParkingFeatureRepository;
import com.parkassist.parking.repository.ParkingSessionRepository;
import com.parkassist.parking.repository.ParkingSlotRepository;
import com.parkassist.parking.repository.ParkingSlotStatusHistoryRepository;
import com.parkassist.parking.repository.VehicleRepository;
import com.parkassist.payment.dto.PaymentSettingRequest;
import com.parkassist.payment.entity.Payment;
import com.parkassist.payment.entity.PaymentMethod;
import com.parkassist.payment.entity.PaymentStatus;
import com.parkassist.payment.repository.PaymentRepository;
import com.parkassist.payment.service.PaymentSettingsService;
import com.parkassist.platform.entity.AuditOutcome;
import com.parkassist.platform.entity.FacilityRegistrationRequest;
import com.parkassist.platform.entity.PlatformAuditAction;
import com.parkassist.platform.repository.FacilityRegistrationRequestRepository;
import com.parkassist.platform.service.PlatformAuditService;
import com.parkassist.pricing.entity.PaymentTiming;
import com.parkassist.pricing.entity.PricingModel;
import com.parkassist.pricing.entity.PricingRule;
import com.parkassist.pricing.entity.PricingSlab;
import com.parkassist.pricing.repository.PricingRuleRepository;
import com.parkassist.pricing.repository.PricingSlabRepository;
import com.parkassist.pricing.service.PricingService;
import com.parkassist.ticket.entity.Ticket;
import com.parkassist.ticket.repository.TicketRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * Demonstration data for a shopping-mall parking facility and the platform around it.
 *
 * <p>Everything here is additive and safe to run more than once: each step checks what already exists and
 * only fills gaps. Existing accounts, passwords, facility names, areas, pricing and records are never changed
 * or removed. Generated tickets start with {@code DM-} like the rest of the demo data.
 */
@Service
public class MallDemoService {
    private static final DateTimeFormatter TICKET_DATE = DateTimeFormatter.ofPattern("yyMMdd");

    /** Platform demo facilities: name, city, state, postal code, admin name, admin username. */
    private static final String[][] PLATFORM_MALLS = {
            {"Riverside Mall Parking", "Pune", "Maharashtra", "411014", "Neha Kulkarni", "riverside.admin"},
            {"Skyline Plaza Mall Parking", "Mumbai", "Maharashtra", "400070", "Arjun Mehta", "skyline.admin"},
            {"Lakeview Mall Parking", "Nagpur", "Maharashtra", "440010", "Pooja Deshmukh", "lakeview.admin"},
    };

    private final FacilityRepository facilityRepository;
    private final UserRepository userRepository;
    private final ParkingAreaRepository areaRepository;
    private final ParkingSlotRepository slotRepository;
    private final ParkingSlotStatusHistoryRepository historyRepository;
    private final ParkingFeatureRepository featureRepository;
    private final PricingRuleRepository ruleRepository;
    private final PricingSlabRepository slabRepository;
    private final PricingService pricingService;
    private final VehicleRepository vehicleRepository;
    private final TicketRepository ticketRepository;
    private final ParkingSessionRepository sessionRepository;
    private final PaymentRepository paymentRepository;
    private final PaymentSettingsService paymentSettingsService;
    private final AuditLogRepository auditLogRepository;
    private final FacilityProvisioningService provisioningService;
    private final FacilityRegistrationRequestRepository requestRepository;
    private final InvitationRepository invitationRepository;
    private final PlatformAuditService platformAuditService;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbc;

    @PersistenceContext
    private EntityManager entityManager;

    public MallDemoService(FacilityRepository facilityRepository, UserRepository userRepository, ParkingAreaRepository areaRepository,
                           ParkingSlotRepository slotRepository, ParkingSlotStatusHistoryRepository historyRepository,
                           ParkingFeatureRepository featureRepository, PricingRuleRepository ruleRepository,
                           PricingSlabRepository slabRepository, PricingService pricingService, VehicleRepository vehicleRepository,
                           TicketRepository ticketRepository, ParkingSessionRepository sessionRepository,
                           PaymentRepository paymentRepository, PaymentSettingsService paymentSettingsService,
                           AuditLogRepository auditLogRepository, FacilityProvisioningService provisioningService,
                           FacilityRegistrationRequestRepository requestRepository, InvitationRepository invitationRepository,
                           PlatformAuditService platformAuditService, PasswordEncoder passwordEncoder, JdbcTemplate jdbc) {
        this.facilityRepository = facilityRepository;
        this.userRepository = userRepository;
        this.areaRepository = areaRepository;
        this.slotRepository = slotRepository;
        this.historyRepository = historyRepository;
        this.featureRepository = featureRepository;
        this.ruleRepository = ruleRepository;
        this.slabRepository = slabRepository;
        this.pricingService = pricingService;
        this.vehicleRepository = vehicleRepository;
        this.ticketRepository = ticketRepository;
        this.sessionRepository = sessionRepository;
        this.paymentRepository = paymentRepository;
        this.paymentSettingsService = paymentSettingsService;
        this.auditLogRepository = auditLogRepository;
        this.provisioningService = provisioningService;
        this.requestRepository = requestRepository;
        this.invitationRepository = invitationRepository;
        this.platformAuditService = platformAuditService;
        this.passwordEncoder = passwordEncoder;
        this.jdbc = jdbc;
    }

    // ---- Target facility ------------------------------------------------------------------------------------------

    /** Explicit ID, else "ParkAssist Demo Facility", else the facility of the {@code admin} account, else the only facility. */
    @Transactional(readOnly = true)
    public Optional<UUID> resolveFacility(String configuredId) {
        if (configuredId != null && !configuredId.isBlank()) return Optional.of(UUID.fromString(configuredId.trim()));
        List<Facility> all = facilityRepository.findAll();
        Optional<Facility> named = all.stream().filter(f -> f.getName().equalsIgnoreCase("ParkAssist Demo Facility")).findFirst();
        if (named.isPresent()) return Optional.of(named.get().getId());
        Optional<UUID> adminFacility = userRepository.findByUsername("admin").filter(u -> u.getFacility() != null)
                .map(u -> u.getFacility().getId());
        if (adminFacility.isPresent()) return adminFacility;
        List<Facility> platformDemo = all.stream().filter(f -> isPlatformDemoName(f.getName())).toList();
        List<Facility> others = all.stream().filter(f -> !platformDemo.contains(f)).toList();
        return others.size() == 1 ? Optional.of(others.get(0).getId()) : Optional.empty();
    }

    // ---- Step 1: mall profile, layout, pricing, features, payment methods -------------------------------------------

    @Transactional
    public List<String> prepareFacility(UUID facilityId) {
        List<String> report = new ArrayList<>();
        Facility facility = facilityRepository.findById(facilityId).orElseThrow();
        User admin = facilityAdmin(facility);

        // Profile: a mall, with contact details filled in only where they are empty.
        if (facility.getFacilityType() != FacilityType.MALL) {
            facility.setFacilityType(FacilityType.MALL);
            report.add("facility type set to Mall");
        }
        if (blank(facility.getCity())) facility.setCity("Pune");
        if (blank(facility.getState())) facility.setState("Maharashtra");
        if (blank(facility.getPostalCode())) facility.setPostalCode("411045");
        if (blank(facility.getContactPhone())) facility.setContactPhone("+91 20 4000 1234");
        if (blank(facility.getContactEmail())) facility.setContactEmail("parking@demomall.example.com");
        if (blank(facility.getOperatingHours())) facility.setOperatingHours("10 am – 11 pm, all days");
        if (blank(facility.getDescription())) {
            facility.setDescription("Shopping mall parking across two basements and the ground level, with EV charging, "
                    + "premium valet, accessible bays near the lifts and a loading dock for deliveries.");
        }
        if (facility.getFloorCount() == null) facility.setFloorCount(3);

        // Layout: a full mall layout for an empty facility, otherwise only the mall-specific areas that are missing.
        List<ParkingArea> areas = new ArrayList<>(areaRepository.findAllByFacilityId(facilityId));
        int before = areas.size();
        if (areas.isEmpty()) {
            areas.add(slotArea(facility, "Basement B1 · Shoppers", "B1-", 40, Set.of(VehicleCategory.FOUR_WHEELER), 6));
            areas.add(slotArea(facility, "Basement B2 · Cars", "B2-", 30, Set.of(VehicleCategory.FOUR_WHEELER), 0));
            areas.add(capacityArea(facility, "Ground · Two-Wheelers", 120, Set.of(VehicleCategory.TWO_WHEELER), true));
            areas.add(slotArea(facility, "Loading Dock", "LD-", 6, Set.of(VehicleCategory.COMMERCIAL), 0));
        }
        if (areas.stream().noneMatch(a -> a.getName().toLowerCase(Locale.ROOT).contains("ev charging"))) {
            areas.add(slotArea(facility, "EV Charging Zone", "EV-", 8, Set.of(VehicleCategory.FOUR_WHEELER), 8));
        }
        if (areas.stream().noneMatch(a -> a.getName().toLowerCase(Locale.ROOT).contains("valet"))) {
            areas.add(slotArea(facility, "Premium Valet", "V-", 10, Set.of(VehicleCategory.FOUR_WHEELER), 0));
        }
        if (areas.size() > before) report.add((areas.size() - before) + " parking areas added");
        entityManager.flush();
        int capacity = areas.stream().mapToInt(a -> a.getAreaType() == ParkingAreaType.CAPACITY_BASED
                ? a.getMaxCapacity() : slotRepository.findAllByAreaFacilityIdAndAreaId(facilityId, a.getId()).size()).sum();
        if (facility.getDeclaredCapacity() == null) facility.setDeclaredCapacity(capacity);

        // Pricing: facility-wide defaults plus mall-specific rules for the valet, EV zone and basement B2.
        int rules = 0;
        rules += defaultRule(facility, areas, VehicleCategory.TWO_WHEELER, false, "10.00", "10.00");
        rules += defaultRule(facility, areas, VehicleCategory.TWO_WHEELER, true, "10.00", "12.00");
        rules += defaultRule(facility, areas, VehicleCategory.FOUR_WHEELER, false, "30.00", "40.00");
        rules += defaultRule(facility, areas, VehicleCategory.FOUR_WHEELER, true, "30.00", "50.00");
        rules += defaultRule(facility, areas, VehicleCategory.COMMERCIAL, false, "60.00", "80.00");
        ParkingArea valet = find(areas, a -> a.getName().toLowerCase(Locale.ROOT).contains("valet"));
        ParkingArea evZone = find(areas, a -> a.getName().toLowerCase(Locale.ROOT).contains("ev charging"));
        ParkingArea b2 = find(areas, a -> a.getName().startsWith("Basement B2"));
        if (valet != null && !hasAreaRule(valet, VehicleCategory.FOUR_WHEELER)) {
            ruleRepository.save(new PricingRule(facility, valet, VehicleCategory.FOUR_WHEELER, false, PricingModel.FLAT,
                    new BigDecimal("200.00"), null, PaymentTiming.PAY_AT_ENTRY));
            rules++;
        }
        if (evZone != null && !hasAreaRule(evZone, VehicleCategory.FOUR_WHEELER)) {
            ruleRepository.save(new PricingRule(facility, evZone, VehicleCategory.FOUR_WHEELER, true, PricingModel.HOURLY,
                    new BigDecimal("40.00"), new BigDecimal("60.00"), PaymentTiming.PAY_AT_EXIT));
            rules++;
        }
        if (b2 != null && !hasAreaRule(b2, VehicleCategory.FOUR_WHEELER)) {
            PricingRule slab = ruleRepository.save(new PricingRule(facility, b2, VehicleCategory.FOUR_WHEELER, false, PricingModel.SLAB,
                    new BigDecimal("0.00"), null, PaymentTiming.PAY_AT_EXIT));
            slabRepository.save(new PricingSlab(slab, 0, 120, new BigDecimal("40.00")));
            slabRepository.save(new PricingSlab(slab, 120, 240, new BigDecimal("80.00")));
            slabRepository.save(new PricingSlab(slab, 240, 480, new BigDecimal("120.00")));
            slabRepository.save(new PricingSlab(slab, 480, null, new BigDecimal("250.00")));
            rules++;
        }
        if (rules > 0) report.add(rules + " pricing rules added");

        // Features and where they are.
        int features = ensureMallFeatures(facility, areas);
        if (features > 0) report.add(features + " parking features added");

        // A couple of blocked bays with a reason and status history (only if none are blocked yet).
        report.addAll(blockSlots(facility, areas, admin));

        // Payment methods, configured through the normal service so the audit log records it.
        if (admin != null) report.addAll(configurePayments(facility, admin));
        entityManager.flush();
        return report;
    }

    // ---- Step 2 (after history): live demo vehicles, today's activity and the audit trail --------------------------

    @Transactional
    public List<String> showcase(UUID facilityId, ZoneId zone) {
        List<String> report = new ArrayList<>();
        Facility facility = facilityRepository.findById(facilityId).orElseThrow();
        User entry = staff(facility, UserRole.STAFF_ENTRY, "roshani1010");
        User exit = staff(facility, UserRole.STAFF_EXIT, "manas1010");
        User admin = facilityAdmin(facility);
        if (entry == null || exit == null) {
            report.add("no active entry/exit staff found; demo vehicles skipped");
            return report;
        }
        List<ParkingArea> areas = areaRepository.findAllByFacilityId(facilityId).stream()
                .filter(a -> a.getStatus() != ParkingAreaStatus.BLOCKED).toList();
        Random random = new Random(LocalDate.now(zone).toEpochDay());
        Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        List<Object[]> sessionTimes = new ArrayList<>();
        List<Object[]> ticketTimes = new ArrayList<>();
        List<Object[]> paymentTimes = new ArrayList<>();
        List<Object[]> auditTimes = new ArrayList<>();

        // Today's completed visits, so today's figures and the recent lists show the demo staff at work.
        Integer today = jdbc.queryForObject("""
                select count(*) from parking_sessions where facility_id = ? and status = 'COMPLETED' and exit_time >= ?
                """, Integer.class, facilityId, Timestamp.from(LocalDate.now(zone).atStartOfDay(zone).toInstant()));
        int added = 0;
        if (today == null || today < 20) {
            Instant dayStart = LocalDate.now(zone).atStartOfDay(zone).plusHours(10).toInstant();
            Instant windowStart = dayStart.isBefore(now.minus(Duration.ofHours(1))) ? dayStart : now.minus(Duration.ofHours(7));
            long windowSeconds = Math.max(3600, Duration.between(windowStart, now.minus(Duration.ofMinutes(40))).getSeconds());
            for (int i = 0; i < 24; i++) {
                VehicleCategory category = random.nextDouble() < 0.3 ? VehicleCategory.TWO_WHEELER
                        : random.nextDouble() < 0.06 ? VehicleCategory.COMMERCIAL : VehicleCategory.FOUR_WHEELER;
                Instant in = windowStart.plusSeconds((long) (random.nextDouble() * windowSeconds));
                Instant out = in.plus(Duration.ofMinutes(20 + random.nextInt(140)));
                if (!out.isBefore(now.minus(Duration.ofMinutes(5)))) out = now.minus(Duration.ofMinutes(5 + random.nextInt(20)));
                if (!out.isAfter(in)) continue;
                ParkingArea area = areaFor(areas, category, false);
                if (area == null) continue;
                ParkingSlot slot = area.getAreaType() == ParkingAreaType.SLOT_BASED ? anySlot(area, random) : null;
                if (area.getAreaType() == ParkingAreaType.SLOT_BASED && slot == null) continue;
                boolean ev = category == VehicleCategory.FOUR_WHEELER && random.nextDouble() < 0.12 && slot != null && slot.isSupportsEv();
                ParkingSession session = newSession(facility, entry, area, slot, category, ev, randomPlate(random), in, random, sessionTimes, ticketTimes);
                BigDecimal charge = price(facility, area, category, ev, Duration.between(in, out));
                session.complete(exit, out);
                session.setFinalCharge(charge);
                PaymentMethod method = new PaymentMethod[]{PaymentMethod.UPI, PaymentMethod.UPI, PaymentMethod.CASH, PaymentMethod.CARD}[random.nextInt(4)];
                Payment payment = paymentRepository.save(new Payment(session, charge, PaymentStatus.COMPLETED, method, exit, null));
                paymentTimes.add(new Object[]{Timestamp.from(out.minusSeconds(45)), payment.getId()});
                String ticket = session.getTicket().getTicketNumber();
                audit(facility, entry, AuditActionType.TICKET_ISSUED, slot, "Ticket " + ticket + " issued to " + session.getVehicle().getLicensePlate(), in, auditTimes);
                audit(facility, exit, AuditActionType.PAYMENT_RECORDED, slot, "Payment of ₹" + charge.toPlainString() + " by " + method + " for ticket " + ticket, out.minusSeconds(45), auditTimes);
                audit(facility, exit, AuditActionType.EXIT_COMPLETED, slot, "Ticket " + ticket + " exited after "
                        + Duration.between(in, out).toMinutes() + " min; charge ₹" + charge.toPlainString() + ", paid ₹" + charge.toPlainString(), out, auditTimes);
                added++;
            }
            if (added > 0) report.add(added + " completed visits added for today");
        }

        // Named demo vehicles that are parked right now, each showing a different exit scenario.
        record Demo(String plate, VehicleCategory category, boolean ev, String areaHint, int minutesAgo, String scenario) {
        }
        List<Demo> demos = List.of(
                new Demo("MH12DE1001", VehicleCategory.FOUR_WHEELER, false, "B1", 130, "NORMAL"),
                new Demo("MH12EV1002", VehicleCategory.FOUR_WHEELER, true, "ev charging", 185, "NORMAL"),
                new Demo("MH12VP1003", VehicleCategory.FOUR_WHEELER, false, "valet", 95, "PREPAID"),
                new Demo("MH12LS1004", VehicleCategory.FOUR_WHEELER, false, "B2", 27 * 60, "OVERNIGHT"),
                new Demo("MH14TW1005", VehicleCategory.TWO_WHEELER, false, "two-wheeler", 45, "NORMAL"),
                new Demo("MH12BT1006", VehicleCategory.FOUR_WHEELER, false, "B1", 125, "TRANSFER_OK"),
                new Demo("MH12BT1007", VehicleCategory.FOUR_WHEELER, false, "B1", 70, "TRANSFER_BAD"),
                new Demo("MH04CV1008", VehicleCategory.COMMERCIAL, false, "loading", 240, "NORMAL"));
        int parked = 0;
        for (Demo demo : demos) {
            if (isParked(facilityId, demo.plate)) continue;
            ParkingArea area = areas.stream().filter(a -> a.getName().toLowerCase(Locale.ROOT).contains(demo.areaHint.toLowerCase(Locale.ROOT))
                    && a.getSupportedCategories().contains(demo.category)).findFirst().orElse(areaFor(areas, demo.category, demo.ev));
            if (area == null) continue;
            ParkingSlot slot = null;
            if (area.getAreaType() == ParkingAreaType.SLOT_BASED) {
                slot = slotRepository.findAllByAreaFacilityIdAndAreaIdAndStatus(facilityId, area.getId(), ParkingSlotStatus.AVAILABLE).stream()
                        .filter(s -> !demo.ev || s.isSupportsEv()).min(Comparator.comparing(ParkingSlot::getSlotNumber)).orElse(null);
                if (slot == null) continue;
                slot = slotRepository.findByIdAndFacilityIdForUpdate(slot.getId(), facilityId).orElseThrow();
                slot.setStatus(ParkingSlotStatus.OCCUPIED);
            } else {
                ParkingArea locked = areaRepository.findByIdAndFacilityIdForUpdate(area.getId(), facilityId).orElseThrow();
                if (locked.getCurrentOccupancy() >= locked.getMaxCapacity()) continue;
                locked.reserveCapacity();
                area = locked;
            }
            Instant in = now.minus(Duration.ofMinutes(demo.minutesAgo));
            ParkingSession session = newSession(facility, entry, area, slot, demo.category, demo.ev, demo.plate, in, random, sessionTimes, ticketTimes);
            String ticket = session.getTicket().getTicketNumber();
            audit(facility, entry, AuditActionType.TICKET_ISSUED, slot, "Ticket " + ticket + " issued to " + demo.plate, in, auditTimes);
            switch (demo.scenario) {
                case "PREPAID" -> {
                    BigDecimal fee = price(facility, area, demo.category, false, Duration.ofMinutes(1));
                    Payment paid = paymentRepository.save(new Payment(session, fee, PaymentStatus.COMPLETED, PaymentMethod.CASH, entry, null));
                    paymentTimes.add(new Object[]{Timestamp.from(in.plusSeconds(40)), paid.getId()});
                    audit(facility, entry, AuditActionType.PAYMENT_RECORDED, slot, "Entry fee ₹" + fee.toPlainString() + " collected in cash for ticket " + ticket, in.plusSeconds(40), auditTimes);
                }
                case "TRANSFER_OK", "TRANSFER_BAD" -> {
                    BigDecimal amount = price(facility, area, demo.category, false, Duration.ofMinutes(demo.minutesAgo));
                    String utr = demo.scenario.equals("TRANSFER_OK") ? "DMUTR600601" : "DMUTR600702";
                    Payment pending = paymentRepository.save(new Payment(session, amount, PaymentStatus.PENDING, PaymentMethod.BANK_TRANSFER, exit, utr));
                    Instant at = now.minus(Duration.ofMinutes(4 + random.nextInt(8)));
                    paymentTimes.add(new Object[]{Timestamp.from(at), pending.getId()});
                    audit(facility, exit, AuditActionType.PAYMENT_PENDING, slot, "Bank transfer ₹" + amount.toPlainString() + " (ref " + utr
                            + ") recorded for ticket " + ticket + "; awaiting verification", at, auditTimes);
                }
                default -> {
                }
            }
            parked++;
        }
        if (parked > 0) report.add(parked + " demo vehicles parked (plates MH12DE1001 … MH04CV1008)");

        // Admin decisions from the last few days, matched to existing demo sessions.
        if (admin != null && !hasDemoAudit(facilityId, "EXIT_OVERRIDE")) {
            List<Map<String, Object>> overrides = jdbc.queryForList("""
                    select s.id, s.exit_time, s.waived_amount, s.exit_override_reason, t.ticket_number
                    from parking_sessions s join tickets t on t.id = s.ticket_id
                    where s.facility_id = ? and s.waived_amount > 0 and s.exit_time > now() - interval '10 days'
                      and t.ticket_number like 'DM-%'
                      and not exists (select 1 from audit_logs a where a.facility_id = s.facility_id
                                      and a.action_type = 'EXIT_OVERRIDE' and a.notes like '%' || t.ticket_number || '%')
                    order by s.exit_time desc limit 6
                    """, facilityId);
            for (Map<String, Object> row : overrides) {
                Instant at = ((Timestamp) row.get("exit_time")).toInstant();
                audit(facility, admin, AuditActionType.EXIT_OVERRIDE, null, "Exit authorised for ticket " + row.get("ticket_number")
                        + " with ₹" + ((BigDecimal) row.get("waived_amount")).toPlainString() + " unpaid. Reason: " + row.get("exit_override_reason"),
                        at.minusSeconds(20), auditTimes);
            }
        }
        List<Map<String, Object>> verified = hasDemoAudit(facilityId, "PAYMENT_VERIFIED") ? List.of() : jdbc.queryForList("""
                select p.amount, p.transaction_reference, p.payment_time, t.ticket_number
                from payments p join parking_sessions s on s.id = p.session_id join tickets t on t.id = s.ticket_id
                where s.facility_id = ? and p.payment_method = 'BANK_TRANSFER' and p.payment_status = 'COMPLETED'
                  and p.payment_time > now() - interval '7 days' and t.ticket_number like 'DM-%'
                  and not exists (select 1 from audit_logs a where a.facility_id = s.facility_id
                                  and a.action_type = 'PAYMENT_VERIFIED' and a.notes like '%' || t.ticket_number || '%')
                order by p.payment_time desc limit 6
                """, facilityId);
        for (Map<String, Object> row : verified) {
            Instant at = ((Timestamp) row.get("payment_time")).toInstant();
            audit(facility, exit, AuditActionType.PAYMENT_VERIFIED, null, "Bank transfer ₹" + ((BigDecimal) row.get("amount")).toPlainString()
                    + " (ref " + row.get("transaction_reference") + ") verified for ticket " + row.get("ticket_number"), at.plusSeconds(30), auditTimes);
        }

        entityManager.flush();
        jdbc.batchUpdate("update parking_sessions set entry_time = ? where id = ?", sessionTimes);
        jdbc.batchUpdate("update tickets set issued_at = ? where id = ?", ticketTimes);
        jdbc.batchUpdate("update payments set payment_time = ? where id = ?", paymentTimes);
        jdbc.batchUpdate("update audit_logs set created_at = ? where id = ?", auditTimes);
        entityManager.clear();
        if (!auditTimes.isEmpty()) report.add(auditTimes.size() + " audit log entries added");
        return report;
    }

    // ---- Step 3: platform (Super Admin) demo ------------------------------------------------------------------------

    /** Creates the other demo malls if missing; returns all of their IDs (history is added where it is missing). */
    @Transactional
    public List<UUID> preparePlatform(UUID mainFacilityId, String demoPassword) {
        List<Facility> all = facilityRepository.findAll();
        List<UUID> existing = all.stream().filter(f -> isPlatformDemoName(f.getName())).map(Facility::getId).toList();
        if (!existing.isEmpty()) return existing;
        User superAdmin = superAdmin();
        PlatformAuditService.Actor actor = superAdmin == null ? PlatformAuditService.Actor.system() : PlatformAuditService.Actor.of(superAdmin);
        String hash = passwordEncoder.encode(demoPassword);
        List<UUID> created = new ArrayList<>();
        for (String[] mall : PLATFORM_MALLS) {
            Facility facility = provisioningService.createFacility(new FacilityDetails(mall[0], FacilityType.MALL,
                    "Mall Road, " + mall[1], 120, mall[1], mall[2], mall[3], "+91 22 4000 " + (1000 + created.size() * 111),
                    "parking@" + mall[5].replace(".admin", "") + ".example.com", 250, 3, "10 am – 11 pm, all days",
                    "Demo mall parking facility."), RegistrationSource.SUPER_ADMIN);
            platformAuditService.record(actor, PlatformAuditAction.FACILITY_REGISTERED, "FACILITY", facility.getId(), facility,
                    AuditOutcome.SUCCESS, Map.of("name", facility.getName(), "code", facility.getCode()));
            if (userRepository.findByUsername(mall[5]).isEmpty()) {
                User admin = provisioningService.createFacilityAdmin(facility, mall[4], mall[5], hash, superAdmin);
                platformAuditService.record(actor, PlatformAuditAction.FACILITY_ADMIN_CREATED, "USER", admin.getId(), facility,
                        AuditOutcome.SUCCESS, Map.of("username", admin.getUsername()));
            }
            created.add(facility.getId());
        }
        // The existing "admin" also manages Skyline Plaza, which shows the facility switcher.
        userRepository.findByUsername("admin").filter(u -> u.getRole() == UserRole.ADMIN).ifPresent(admin -> {
            Facility skyline = facilityRepository.findById(created.get(1)).orElseThrow();
            provisioningService.assign(admin, skyline, superAdmin);
            platformAuditService.record(actor, PlatformAuditAction.FACILITY_ADMIN_ASSIGNMENTS_CHANGED, "USER", admin.getId(), skyline,
                    AuditOutcome.SUCCESS, Map.of("username", admin.getUsername(), "added", skyline.getName()));
        });
        return created;
    }

    /** Suspension, registration queue, invitations and audit entries for the Super Admin screens. */
    @Transactional
    public List<String> finishPlatform(String demoPassword) {
        List<String> report = new ArrayList<>();
        User superAdmin = superAdmin();
        PlatformAuditService.Actor actor = superAdmin == null ? PlatformAuditService.Actor.system() : PlatformAuditService.Actor.of(superAdmin);
        String by = superAdmin == null ? "system" : superAdmin.getUsername();

        facilityRepository.findAll().stream().filter(f -> f.getName().equalsIgnoreCase(PLATFORM_MALLS[2][0])
                && f.getStatus() == FacilityStatus.ACTIVE).findFirst().ifPresent(lakeview -> {
            lakeview.changeStatus(FacilityStatus.SUSPENDED, "Annual fire-safety audit pending; reopening after inspection.");
            platformAuditService.record(actor, PlatformAuditAction.FACILITY_STATUS_CHANGED, "FACILITY", lakeview.getId(), lakeview,
                    AuditOutcome.SUCCESS, Map.of("from", "ACTIVE", "to", "SUSPENDED", "reason", "Annual fire-safety audit pending"));
            report.add(lakeview.getName() + " suspended (shows suspended access)");
        });

        if (invitationRepository.findByCodeForUpdate("PA-DEMO-GALAXY").isPresent()) return report;
        Instant now = Instant.now();
        Invitation galaxy = invitation("PA-DEMO-GALAXY", now.plus(Duration.ofDays(7)), 1, true, "Galaxy Mall, Aurangabad", superAdmin, by);
        Invitation orchid = invitation("PA-DEMO-ORCHID", now.plus(Duration.ofDays(2)), 1, true, "Orchid Mall, Nashik", superAdmin, by);
        Invitation harbour = invitation("PA-DEMO-HARBOUR", now.plus(Duration.ofDays(5)), 3, true, "Harbour Point Mall, Thane", superAdmin, by);
        Invitation expired = invitation("PA-DEMO-EXPIRED", now.minus(Duration.ofDays(3)), 1, true, "Sunrise Mall, Kolhapur", superAdmin, by);
        Invitation revoked = invitation("PA-DEMO-REVOKED", now.plus(Duration.ofDays(4)), 1, true, "Metro Junction Mall, Pune", superAdmin, by);
        revoked.revoke(by);
        orchid.markUsed("orchid.admin");
        harbour.markUsed("harbour.admin");
        for (Invitation inv : List.of(galaxy, orchid, harbour, expired, revoked)) {
            platformAuditService.record(actor, PlatformAuditAction.INVITATION_CREATED, "INVITATION", inv.getId(), null, AuditOutcome.SUCCESS,
                    Map.of("intendedFor", inv.getIntendedFor(), "maxUses", inv.getMaxUses()));
        }
        platformAuditService.record(actor, PlatformAuditAction.INVITATION_REVOKED, "INVITATION", revoked.getId(), null, AuditOutcome.SUCCESS,
                Map.of("intendedFor", revoked.getIntendedFor()));
        report.add("5 invitation codes (use PA-DEMO-GALAXY to register a new mall live)");

        String hash = passwordEncoder.encode(demoPassword);
        List<Object[]> submitted = new ArrayList<>();
        if (userRepository.findByUsername("orchid.admin").isEmpty()) {
            FacilityRegistrationRequest r = request("Orchid Mall Parking", "College Road, Nashik", "Nashik", "422005", "Rahul Patil",
                    "orchid.admin", hash, 180, orchid);
            submitted.add(new Object[]{Timestamp.from(now.minus(Duration.ofHours(20))), r.getId()});
            platformAuditService.record(PlatformAuditService.Actor.anonymous("orchid.admin"), PlatformAuditAction.REGISTRATION_SUBMITTED,
                    "REGISTRATION", r.getId(), null, AuditOutcome.SUCCESS, Map.of("facility", "Orchid Mall Parking"));
        }
        if (userRepository.findByUsername("harbour.admin").isEmpty()) {
            FacilityRegistrationRequest r = request("Harbour Point Mall Parking", "Ghodbunder Road, Thane", "Thane", "400615", "Sneha Joshi",
                    "harbour.admin", hash, 320, harbour);
            submitted.add(new Object[]{Timestamp.from(now.minus(Duration.ofHours(5))), r.getId()});
            platformAuditService.record(PlatformAuditService.Actor.anonymous("harbour.admin"), PlatformAuditAction.REGISTRATION_SUBMITTED,
                    "REGISTRATION", r.getId(), null, AuditOutcome.SUCCESS, Map.of("facility", "Harbour Point Mall Parking"));
        }
        FacilityRegistrationRequest rejected = request("City Centre Parking", "Station Road, Solapur", "Solapur", "413001", "Vikram Shinde",
                "citycentre.admin", null, 90, null);
        rejected.reject(superAdmin, "Documents incomplete: occupancy certificate missing. Please apply again with the certificate.");
        submitted.add(new Object[]{Timestamp.from(now.minus(Duration.ofDays(6))), rejected.getId()});
        platformAuditService.record(actor, PlatformAuditAction.REGISTRATION_REJECTED, "REGISTRATION", rejected.getId(), null,
                AuditOutcome.SUCCESS, Map.of("facility", "City Centre Parking"));
        entityManager.flush();
        jdbc.batchUpdate("update facility_registration_requests set submitted_at = ? where id = ?", submitted);
        jdbc.update("update facility_registration_requests set reviewed_at = ? where id = ?",
                Timestamp.from(now.minus(Duration.ofDays(5))), rejected.getId());
        report.add("registration queue: 2 pending, 1 rejected");
        return report;
    }

    // ---- Helpers ---------------------------------------------------------------------------------------------------

    private Invitation invitation(String code, Instant expires, int maxUses, boolean approval, String intendedFor, User creator, String by) {
        Invitation invitation = new Invitation(code, null, UserRole.ADMIN, by, expires);
        invitation.configure(maxUses, approval, intendedFor, creator);
        return invitationRepository.save(invitation);
    }

    private FacilityRegistrationRequest request(String name, String address, String city, String postal, String adminName, String username,
                                                String hash, int capacity, Invitation invitation) {
        FacilityRegistrationRequest r = new FacilityRegistrationRequest(RegistrationSource.INVITATION, name, FacilityType.MALL, address, 120,
                adminName, username, hash == null ? passwordEncoder.encode(UUID.randomUUID().toString()) : hash);
        r.details(city, "Maharashtra", postal, "+91 98200 " + (10000 + Math.abs(username.hashCode() % 89999)),
                username.replace(".admin", "") + "@mall.example.com", capacity, 2, "10 am – 10 pm", "Shopping mall parking.");
        if (invitation != null) r.attachInvitation(invitation);
        return requestRepository.save(r);
    }

    private ParkingSession newSession(Facility facility, User entry, ParkingArea area, ParkingSlot slot, VehicleCategory category, boolean ev,
                                      String plate, Instant in, Random random, List<Object[]> sessionTimes, List<Object[]> ticketTimes) {
        Vehicle vehicle = vehicleRepository.save(new Vehicle(facility, category, ev, plate));
        Ticket ticket = ticketRepository.save(new Ticket(ticketNumber(in, random)));
        ParkingSession session = sessionRepository.save(new ParkingSession(facility, ticket, vehicle, area, slot, entry));
        sessionTimes.add(new Object[]{Timestamp.from(in), session.getId()});
        ticketTimes.add(new Object[]{Timestamp.from(in), ticket.getId()});
        return session;
    }

    private void audit(Facility facility, User actor, AuditActionType type, ParkingSlot slot, String notes, Instant at, List<Object[]> times) {
        AuditLog log = auditLogRepository.save(new AuditLog(facility, actor, type, null, slot, notes));
        times.add(new Object[]{Timestamp.from(at), log.getId()});
    }

    private boolean hasDemoAudit(UUID facilityId, String action) {
        Integer n = jdbc.queryForObject("select count(*) from audit_logs where facility_id = ? and action_type = ? and notes like '%DM-%'",
                Integer.class, facilityId, action);
        return n != null && n > 0;
    }

    private boolean isParked(UUID facilityId, String plate) {
        Integer n = jdbc.queryForObject("""
                select count(*) from parking_sessions s join vehicles v on v.id = s.vehicle_id
                where s.facility_id = ? and s.status = 'ACTIVE' and upper(replace(replace(v.license_plate, ' ', ''), '-', '')) = ?
                """, Integer.class, facilityId, plate);
        return n != null && n > 0;
    }

    private ParkingArea areaFor(List<ParkingArea> areas, VehicleCategory category, boolean ev) {
        return areas.stream().filter(a -> a.getSupportedCategories().contains(category))
                .filter(a -> !a.getName().toLowerCase(Locale.ROOT).contains("valet"))
                .sorted(Comparator.comparing((ParkingArea a) -> ev && !a.isSupportsEv()).thenComparing(ParkingArea::getName))
                .findFirst().orElse(null);
    }

    private ParkingSlot anySlot(ParkingArea area, Random random) {
        List<ParkingSlot> slots = slotRepository.findAllByAreaFacilityIdAndAreaId(area.getFacility().getId(), area.getId());
        return slots.isEmpty() ? null : slots.get(random.nextInt(slots.size()));
    }

    private BigDecimal price(Facility facility, ParkingArea area, VehicleCategory category, boolean ev, Duration stay) {
        try {
            return pricingService.calculate(facility.getId(), area.getId(), category, ev, stay);
        } catch (RuntimeException exception) {
            return pricingService.calculate(facility.getId(), area.getId(), category, false, stay);
        }
    }

    private String ticketNumber(Instant entry, Random random) {
        String date = TICKET_DATE.format(entry.atZone(ZoneId.of("UTC")));
        String candidate;
        do {
            candidate = DemoDataService.TICKET_PREFIX + date + "-" + Integer.toHexString(0x100000 + random.nextInt(0xEFFFFF)).toUpperCase(Locale.ROOT);
        } while (ticketRepository.findByTicketNumber(candidate).isPresent());
        return candidate;
    }

    private static String randomPlate(Random random) {
        String[] states = {"MH12", "MH12", "MH14", "MH12", "MH04", "MH43", "KA05", "GJ01"};
        return states[random.nextInt(states.length)] + (char) ('A' + random.nextInt(26)) + (char) ('A' + random.nextInt(26))
                + String.format("%04d", 1000 + random.nextInt(9000));
    }

    private int defaultRule(Facility facility, List<ParkingArea> areas, VehicleCategory category, boolean ev, String base, String hourly) {
        boolean covered = areas.stream().allMatch(area -> !area.getSupportedCategories().contains(category)
                || pricingService.findEffectiveRule(facility.getId(), area.getId(), category, ev).isPresent());
        if (covered) return 0;
        Integer sameScope = jdbc.queryForObject("""
                select count(*) from pricing_rules where facility_id = ? and parking_area_id is null and vehicle_category = ?
                  and pricing_model = 'HOURLY' and supports_ev = ?
                """, Integer.class, facility.getId(), category.name(), ev);
        if (sameScope != null && sameScope > 0) return 0;
        ruleRepository.save(new PricingRule(facility, null, category, ev, PricingModel.HOURLY, new BigDecimal(base), new BigDecimal(hourly),
                PaymentTiming.PAY_AT_EXIT));
        entityManager.flush();
        return 1;
    }

    private boolean hasAreaRule(ParkingArea area, VehicleCategory category) {
        Integer n = jdbc.queryForObject("select count(*) from pricing_rules where parking_area_id = ? and vehicle_category = ?",
                Integer.class, area.getId(), category.name());
        return n != null && n > 0;
    }

    private int ensureMallFeatures(Facility facility, List<ParkingArea> areas) {
        List<String> existing = featureRepository.findAllByFacilityId(facility.getId()).stream()
                .map(f -> f.getFeatureName().toLowerCase(Locale.ROOT)).toList();
        ParkingArea b1 = find(areas, a -> a.getName().startsWith("Basement B1") || a.getName().startsWith("Level 1"));
        if (b1 == null) b1 = areas.stream().filter(a -> a.getSupportedCategories().contains(VehicleCategory.FOUR_WHEELER)).findFirst().orElse(areas.get(0));
        ParkingArea b2 = find(areas, a -> a.getName().startsWith("Basement B2") || a.getName().startsWith("Level 2"));
        if (b2 == null) b2 = b1;
        ParkingArea evZone = find(areas, a -> a.getName().toLowerCase(Locale.ROOT).contains("ev charging"));
        ParkingArea valet = find(areas, a -> a.getName().toLowerCase(Locale.ROOT).contains("valet"));
        ParkingArea bikes = find(areas, a -> a.getAreaType() == ParkingAreaType.CAPACITY_BASED);
        String b1Floor = b1.getName().startsWith("Level") ? "Level 1" : "Basement 1";
        String b2Floor = b2.getName().startsWith("Level") ? "Level 2" : "Basement 2";
        int created = 0;

        Map<String, ParkingFeature> toLink = new LinkedHashMap<>();
        if (!existing.contains("ev charging")) {
            ParkingFeature ev = feature(facility, "EV Charging", FeatureCategory.EV_CHARGING, "Fast and slow chargers for electric cars and bikes.");
            ParkingArea evArea = evZone != null ? evZone : b1;
            location(ev, evArea, "EV-01", b1Floor, "EV Charging Zone", "EV-01", null, FeatureLocationStatus.AVAILABLE, "{\"connectorType\":\"CCS2\",\"powerKw\":60}", 0);
            location(ev, evArea, "EV-02", b1Floor, "EV Charging Zone", "EV-02", null, FeatureLocationStatus.IN_USE, "{\"connectorType\":\"CCS2\",\"powerKw\":30}", 1);
            location(ev, evArea, "EV-03", b1Floor, "EV Charging Zone", "EV-03", null, FeatureLocationStatus.AVAILABLE, "{\"connectorType\":\"TYPE_2\",\"powerKw\":22}", 2);
            location(ev, evArea, "EV-04", b1Floor, "EV Charging Zone", "EV-04", null, FeatureLocationStatus.OUT_OF_SERVICE, "{\"connectorType\":\"TYPE_2\",\"powerKw\":7.4}", 3);
            if (bikes != null) location(ev, bikes, "EV-B1", "Ground", "Two-wheeler bay, north wall", null, null, FeatureLocationStatus.AVAILABLE, "{\"connectorType\":\"BHARAT_AC001\",\"powerKw\":3.3}", 4);
            toLink.put("ev", ev);
        }
        if (!existing.contains("accessible parking")) {
            ParkingFeature accessible = feature(facility, "Accessible Parking", FeatureCategory.ACCESSIBLE_PARKING, "Wide bays next to the lift lobby, nearest to the mall entrance.");
            location(accessible, b1, "ACC-B1", b1Floor, "Lift lobby A", null, "Two bays beside Lift A", FeatureLocationStatus.AVAILABLE, "{\"spaces\":2,\"nearElevator\":true}", 0);
            location(accessible, b2, "ACC-B2", b2Floor, "Lift lobby B", null, null, FeatureLocationStatus.AVAILABLE, "{\"spaces\":2,\"nearElevator\":true}", 1);
            toLink.put("accessible", accessible);
        }
        if (!existing.contains("covered parking")) {
            ParkingFeature covered = feature(facility, "Covered Parking", FeatureCategory.COVERED_PARKING, "Both basements are covered and protected from sun and rain.");
            location(covered, b2, null, b2Floor, "Entire level", null, null, FeatureLocationStatus.AVAILABLE, "{\"clearanceHeightM\":2.2}", 0);
            toLink.put("covered", covered);
        }
        if (!existing.contains("cctv surveillance")) {
            ParkingFeature cctv = feature(facility, "CCTV Surveillance", FeatureCategory.SECURITY_CAMERA, "24×7 recorded camera coverage.");
            location(cctv, null, "CAM-01", "Ground", "Entry ramp", null, null, FeatureLocationStatus.AVAILABLE, "{\"coverage\":\"Entry ramp and boom barrier\",\"recording24x7\":true}", 0);
            location(cctv, b1, "CAM-02", b1Floor, "Centre aisle", null, null, FeatureLocationStatus.AVAILABLE, "{\"coverage\":\"Shopper bays\",\"recording24x7\":true}", 1);
            location(cctv, b2, "CAM-03", b2Floor, "Centre aisle", null, null, FeatureLocationStatus.AVAILABLE, "{\"coverage\":\"Basement 2 deck\",\"recording24x7\":true}", 2);
            location(cctv, null, "CAM-04", "Ground", "Exit gate", null, null, FeatureLocationStatus.OUT_OF_SERVICE, "{\"coverage\":\"Exit lane\",\"recording24x7\":true}", 3);
            created++;
            featureRepository.save(cctv);
        }
        if (!existing.contains("mall lifts")) {
            ParkingFeature lifts = feature(facility, "Mall Lifts", FeatureCategory.ELEVATOR, "Lifts from the parking levels to every shopping floor.");
            location(lifts, b1, "LIFT-A", b1Floor, "Lift lobby A", null, "Goes to the food court on level 3", FeatureLocationStatus.AVAILABLE, "{\"capacityPersons\":13}", 0);
            location(lifts, b2, "LIFT-B", b2Floor, "Lift lobby B", null, null, FeatureLocationStatus.IN_USE, "{\"capacityPersons\":13}", 1);
            created++;
            featureRepository.save(lifts);
        }
        if (!existing.contains("restrooms")) {
            ParkingFeature restroom = feature(facility, "Restrooms", FeatureCategory.RESTROOM, null);
            location(restroom, b1, null, b1Floor, "Lift lobby A", null, "Next to the lifts", FeatureLocationStatus.AVAILABLE, "{\"accessible\":true}", 0);
            created++;
            featureRepository.save(restroom);
        }
        if (!existing.contains("car wash")) {
            ParkingFeature wash = feature(facility, "Car Wash", FeatureCategory.CAR_WASH, "Exterior wash while you shop; pay at the wash bay.");
            location(wash, b2, "WASH-1", b2Floor, "Near exit ramp", null, null, FeatureLocationStatus.AVAILABLE, "{\"hours\":\"10 am – 9 pm\"}", 0);
            created++;
            featureRepository.save(wash);
        }
        if (!existing.contains("valet service")) {
            ParkingFeature valetFeature = feature(facility, "Valet Service", FeatureCategory.VALET, "Drop your car at the main entrance; collect it at the valet desk.");
            location(valetFeature, valet, "VALET-1", "Ground", "Main entrance porch", null, null, FeatureLocationStatus.AVAILABLE, "{\"hours\":\"11 am – 11 pm\"}", 0);
            toLink.put("valet", valetFeature);
        }
        for (Map.Entry<String, ParkingFeature> entry : toLink.entrySet()) {
            ParkingFeature saved = featureRepository.save(entry.getValue());
            created++;
            ParkingArea target = switch (entry.getKey()) {
                case "ev" -> evZone;
                case "accessible" -> b1;
                case "covered" -> b2;
                case "valet" -> valet;
                default -> null;
            };
            if (target != null) target.getFeatures().add(saved);
        }
        return created;
    }

    private List<String> blockSlots(Facility facility, List<ParkingArea> areas, User admin) {
        Integer blocked = jdbc.queryForObject("""
                select count(*) from parking_slots s join parking_areas a on a.id = s.area_id
                where a.facility_id = ? and s.status = 'BLOCKED'
                """, Integer.class, facility.getId());
        if (blocked != null && blocked > 0) return List.of();
        ParkingArea b2 = find(areas, a -> a.getAreaType() == ParkingAreaType.SLOT_BASED
                && (a.getName().startsWith("Basement B2") || a.getName().startsWith("Level 2")));
        if (b2 == null) b2 = find(areas, a -> a.getAreaType() == ParkingAreaType.SLOT_BASED && !a.getName().toLowerCase(Locale.ROOT).contains("valet"));
        if (b2 == null) return List.of();
        List<ParkingSlot> free = slotRepository.findAllByAreaFacilityIdAndAreaIdAndStatus(facility.getId(), b2.getId(), ParkingSlotStatus.AVAILABLE)
                .stream().sorted(Comparator.comparing(ParkingSlot::getSlotNumber).reversed()).toList();
        if (free.size() < 3) return List.of();
        List<Object[]> times = new ArrayList<>();
        Instant now = Instant.now();
        String[][] plan = {{"Water seepage from ceiling — under repair", "BLOCK"}, {"Reserved for mall event stage setup", "BLOCK"},
                {"Floor marking repainted", "REOPEN"}};
        for (int i = 0; i < plan.length; i++) {
            ParkingSlot slot = free.get(i);
            Instant at = now.minus(Duration.ofHours(30 + i * 20L));
            ParkingSlotStatusHistory h1 = historyRepository.save(new ParkingSlotStatusHistory(slot, ParkingSlotStatus.AVAILABLE, ParkingSlotStatus.BLOCKED, plan[i][0], admin));
            times.add(new Object[]{Timestamp.from(at), h1.getId()});
            AuditLog a1 = auditLogRepository.save(new AuditLog(facility, admin, AuditActionType.SLOT_BLOCKED, slot, slot,
                    "Parking slot " + slot.getSlotNumber() + " status changed to BLOCKED (Reason: " + plan[i][0] + ")"));
            jdbc.update("update audit_logs set created_at = ? where id = ?", Timestamp.from(at), a1.getId());
            if (plan[i][1].equals("BLOCK")) {
                slot.setStatus(ParkingSlotStatus.BLOCKED);
                slot.setBlockedReason(plan[i][0]);
            } else {
                Instant back = at.plus(Duration.ofHours(6));
                ParkingSlotStatusHistory h2 = historyRepository.save(new ParkingSlotStatusHistory(slot, ParkingSlotStatus.BLOCKED, ParkingSlotStatus.AVAILABLE, "Work completed", admin));
                times.add(new Object[]{Timestamp.from(back), h2.getId()});
                AuditLog a2 = auditLogRepository.save(new AuditLog(facility, admin, AuditActionType.STATUS_CHANGED, slot, slot,
                        "Parking slot " + slot.getSlotNumber() + " status changed to AVAILABLE"));
                jdbc.update("update audit_logs set created_at = ? where id = ?", Timestamp.from(back), a2.getId());
            }
        }
        entityManager.flush();
        jdbc.batchUpdate("update parking_slot_status_history set changed_at = ? where id = ?", times);
        return List.of("2 bays blocked with reasons in " + b2.getName() + " (plus one reopened)");
    }

    private List<String> configurePayments(Facility facility, User admin) {
        List<String> report = new ArrayList<>();
        Map<PaymentMethod, com.parkassist.payment.dto.PaymentSettingResponse> current = new LinkedHashMap<>();
        paymentSettingsService.list(facility.getId()).forEach(s -> current.put(s.method(), s));
        var upi = current.get(PaymentMethod.UPI);
        if (upi == null || !upi.enabled() || blank(upi.upiId())) {
            // Keep any UPI ID the facility already has; only fill in a demo one when there is none.
            String upiId = upi != null && !blank(upi.upiId()) ? upi.upiId() : "parkassistmall@okhdfcbank";
            paymentSettingsService.update(facility.getId(), admin.getId(), PaymentMethod.UPI, new PaymentSettingRequest(true,
                    upi != null && !blank(upi.displayLabel()) ? upi.displayLabel() : "UPI / QR",
                    upi != null && !blank(upi.instructions()) ? upi.instructions() : "Scan the QR at the counter or pay to the UPI ID shown.",
                    upi != null && !blank(upi.accountHolderName()) ? upi.accountHolderName() : "ParkAssist Demo Mall",
                    null, null, null, null, upiId));
            report.add("UPI enabled");
        }
        var bank = current.get(PaymentMethod.BANK_TRANSFER);
        if (bank == null || !bank.enabled()) {
            boolean hasOwnDetails = bank != null && !blank(bank.accountHolderName()) && !blank(bank.bankName()) && !blank(bank.ifscCode())
                    && bank.accountNumberMasked() != null && !bank.accountNumberUnreadable();
            if (hasOwnDetails) {
                // The facility's own bank details stay; the method is only switched on.
                paymentSettingsService.update(facility.getId(), admin.getId(), PaymentMethod.BANK_TRANSFER, new PaymentSettingRequest(true,
                        bank.displayLabel(), bank.instructions(), bank.accountHolderName(), null, bank.bankName(), bank.ifscCode(),
                        bank.branchName(), bank.upiId()));
                report.add("bank transfer enabled with the facility's existing bank details");
            } else {
                paymentSettingsService.update(facility.getId(), admin.getId(), PaymentMethod.BANK_TRANSFER, new PaymentSettingRequest(true,
                        "Bank transfer", "Transfer the exact amount and show the UTR number to the exit operator.",
                        "ParkAssist Demo Mall Pvt Ltd", "50100123456789", "HDFC Bank", "HDFC0001234", "Baner, Pune", null));
                report.add("bank transfer enabled (demo account ending 6789)");
            }
        }
        for (PaymentMethod method : List.of(PaymentMethod.CASH, PaymentMethod.CARD)) {
            var setting = current.get(method);
            if (setting != null && !setting.enabled()) {
                paymentSettingsService.update(facility.getId(), admin.getId(), method, new PaymentSettingRequest(true, setting.displayLabel(),
                        setting.instructions(), null, null, null, null, null, null));
                report.add(method.name().toLowerCase(Locale.ROOT) + " enabled");
            }
        }
        return report;
    }

    private ParkingArea slotArea(Facility facility, String name, String prefix, int count, Set<VehicleCategory> categories, int evSlots) {
        ParkingArea area = new ParkingArea(facility, name, ParkingAreaType.SLOT_BASED, null);
        area.setSupportedCategories(categories);
        area.setSupportsEv(evSlots > 0);
        area = areaRepository.save(area);
        for (int i = 1; i <= count; i++) {
            ParkingSlot slot = new ParkingSlot(area, prefix + String.format("%02d", i));
            slot.setSupportedCategories(categories);
            slot.setSupportsEv(i <= evSlots);
            slotRepository.save(slot);
        }
        return area;
    }

    private ParkingArea capacityArea(Facility facility, String name, int capacity, Set<VehicleCategory> categories, boolean ev) {
        ParkingArea area = new ParkingArea(facility, name, ParkingAreaType.CAPACITY_BASED, capacity);
        area.setSupportedCategories(categories);
        area.setSupportsEv(ev);
        return areaRepository.save(area);
    }

    private ParkingFeature feature(Facility facility, String name, FeatureCategory category, String description) {
        ParkingFeature feature = new ParkingFeature(facility, name);
        feature.configure(name, category, description, FeatureStatus.ACTIVE, null);
        return feature;
    }

    private void location(ParkingFeature feature, ParkingArea area, String identifier, String floor, String zone, String slotRef,
                          String description, FeatureLocationStatus status, String attributes, int order) {
        FeatureLocation location = new FeatureLocation(feature);
        location.configure(area, identifier, floor, zone, slotRef, description, status, attributes, order);
        feature.getLocations().add(location);
    }

    private User staff(Facility facility, UserRole role, String preferredUsername) {
        List<User> users = userRepository.findAllByFacilityId(facility.getId()).stream()
                .filter(u -> u.getRole() == role && u.isActive()).toList();
        return users.stream().filter(u -> u.getUsername().equalsIgnoreCase(preferredUsername)).findFirst()
                .orElse(users.stream().findFirst().orElse(null));
    }

    private User facilityAdmin(Facility facility) {
        List<User> admins = userRepository.findAllByFacilityId(facility.getId()).stream()
                .filter(u -> u.getRole() == UserRole.ADMIN && u.isActive()).toList();
        return admins.stream().filter(u -> u.getUsername().equals("admin")).findFirst().orElse(admins.stream().findFirst().orElse(null));
    }

    private User superAdmin() {
        return userRepository.findAllByRole(UserRole.SUPER_ADMIN).stream().filter(User::isActive).findFirst().orElse(null);
    }

    private static ParkingArea find(List<ParkingArea> areas, Predicate<ParkingArea> test) {
        return areas.stream().filter(test).findFirst().orElse(null);
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    static boolean isPlatformDemoName(String name) {
        for (String[] mall : PLATFORM_MALLS) if (mall[0].equalsIgnoreCase(name)) return true;
        return false;
    }
}
