package com.parkassist.demo;

import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.common.exception.ResourceNotFoundException;
import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.repository.FacilityRepository;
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
import com.parkassist.parking.entity.Vehicle;
import com.parkassist.parking.entity.VehicleCategory;
import com.parkassist.parking.repository.ParkingAreaRepository;
import com.parkassist.parking.repository.ParkingFeatureRepository;
import com.parkassist.parking.repository.ParkingSessionRepository;
import com.parkassist.parking.repository.ParkingSlotRepository;
import com.parkassist.parking.repository.VehicleRepository;
import com.parkassist.payment.entity.Payment;
import com.parkassist.payment.entity.PaymentMethod;
import com.parkassist.payment.entity.PaymentStatus;
import com.parkassist.payment.repository.PaymentRepository;
import com.parkassist.pricing.entity.PaymentTiming;
import com.parkassist.pricing.entity.PricingModel;
import com.parkassist.pricing.entity.PricingRule;
import com.parkassist.pricing.repository.PricingRuleRepository;
import com.parkassist.pricing.service.PricingService;
import com.parkassist.ticket.entity.Ticket;
import com.parkassist.ticket.repository.TicketRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;

/**
 * Adds realistic sample records to one facility for demonstrations and analytics.
 *
 * <p>Additive and conservative:
 * <ul>
 *   <li>Never updates or deletes existing records. Layout, pricing and features are created only when the facility
 *       has none, otherwise existing ones are reused.</li>
 *   <li>Live sessions only take slots that are currently AVAILABLE, and capacity areas only take free capacity.</li>
 *   <li>Seeded tickets use the {@code DM-} prefix. If the facility already has them, seeding is skipped.</li>
 *   <li>Payment settings (bank details) are never seeded, so no fictitious account is shown to customers.</li>
 *   <li>Operator attribution uses the facility's existing staff accounts. If none exist, inactive placeholder
 *       accounts with random unusable passwords are created.</li>
 * </ul>
 */
@Service
public class DemoDataService {
    public static final String TICKET_PREFIX = "DM-";
    private static final Logger log = LoggerFactory.getLogger(DemoDataService.class);
    private static final DateTimeFormatter TICKET_DATE = DateTimeFormatter.ofPattern("yyMMdd");
    private static final String[] STATES = {"MH", "MH", "MH", "KA", "DL", "GJ", "TN", "TS", "HR", "UP", "RJ", "KL"};
    private static final double[] HOURLY_WEIGHTS = {
            0.2, 0.1, 0.1, 0.1, 0.2, 0.5, 1.2, 2.6, 4.2, 5.0, 4.6, 3.8,
            3.4, 3.2, 3.0, 3.1, 3.6, 4.4, 5.2, 4.8, 3.6, 2.2, 1.1, 0.5};

    private final FacilityRepository facilityRepository;
    private final UserRepository userRepository;
    private final ParkingAreaRepository areaRepository;
    private final ParkingSlotRepository slotRepository;
    private final ParkingFeatureRepository featureRepository;
    private final PricingRuleRepository ruleRepository;
    private final PricingService pricingService;
    private final VehicleRepository vehicleRepository;
    private final TicketRepository ticketRepository;
    private final ParkingSessionRepository sessionRepository;
    private final PaymentRepository paymentRepository;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbcTemplate;

    @PersistenceContext
    private EntityManager entityManager;

    public DemoDataService(FacilityRepository facilityRepository, UserRepository userRepository,
                           ParkingAreaRepository areaRepository, ParkingSlotRepository slotRepository,
                           ParkingFeatureRepository featureRepository, PricingRuleRepository ruleRepository,
                           PricingService pricingService, VehicleRepository vehicleRepository,
                           TicketRepository ticketRepository, ParkingSessionRepository sessionRepository,
                           PaymentRepository paymentRepository, PasswordEncoder passwordEncoder, JdbcTemplate jdbcTemplate) {
        this.facilityRepository = facilityRepository;
        this.userRepository = userRepository;
        this.areaRepository = areaRepository;
        this.slotRepository = slotRepository;
        this.featureRepository = featureRepository;
        this.ruleRepository = ruleRepository;
        this.pricingService = pricingService;
        this.vehicleRepository = vehicleRepository;
        this.ticketRepository = ticketRepository;
        this.sessionRepository = sessionRepository;
        this.paymentRepository = paymentRepository;
        this.passwordEncoder = passwordEncoder;
        this.jdbcTemplate = jdbcTemplate;
    }

    public record Result(boolean seeded, String message, int areasCreated, int slotsCreated, int pricingRulesCreated,
                         int featuresCreated, int historicalSessions, int activeSessions, int payments) {
    }

    public boolean alreadySeeded(UUID facilityId) {
        Integer count = jdbcTemplate.queryForObject("""
                select count(*) from parking_sessions s join tickets t on t.id = s.ticket_id
                where s.facility_id = ? and t.ticket_number like 'DM-%'
                """, Integer.class, facilityId);
        return count != null && count > 0;
    }

    @Transactional
    public Result seed(UUID facilityId, int days, long randomSeed, ZoneId zone) {
        Facility facility = facilityRepository.findById(facilityId)
                .orElseThrow(() -> new ResourceNotFoundException("Facility " + facilityId + " not found"));
        if (alreadySeeded(facilityId)) {
            return new Result(false, "Facility already contains demo sessions (tickets starting DM-); nothing added.",
                    0, 0, 0, 0, 0, 0, 0);
        }
        Random random = new Random(randomSeed);
        Counters counters = new Counters();

        User entryStaff = staff(facility, UserRole.STAFF_ENTRY, "demo_entry_operator", "Demo Entry Operator");
        User exitStaff = staff(facility, UserRole.STAFF_EXIT, "demo_exit_operator", "Demo Exit Operator");

        List<ParkingArea> areas = ensureLayout(facility, counters);
        ensurePricing(facility, areas, counters);
        ensureFeatures(facility, areas, counters);
        entityManager.flush();

        Map<UUID, List<ParkingSlot>> slotsByArea = new HashMap<>();
        for (ParkingArea area : areas) {
            if (area.getAreaType() == ParkingAreaType.SLOT_BASED) {
                slotsByArea.put(area.getId(), new ArrayList<>(slotRepository.findAllByAreaFacilityIdAndAreaId(facilityId, area.getId())));
            }
        }
        List<ParkingArea> usable = areas.stream().filter(area -> area.getStatus() != ParkingAreaStatus.BLOCKED
                && !area.getSupportedCategories().isEmpty()
                && (area.getAreaType() == ParkingAreaType.CAPACITY_BASED || !slotsByArea.getOrDefault(area.getId(), List.of()).isEmpty())).toList();
        if (usable.isEmpty()) {
            return new Result(false, "No usable parking areas with slots or capacity; add areas first.", counters.areas, counters.slots,
                    counters.rules, counters.features, 0, 0, 0);
        }

        Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        LocalDate today = LocalDate.now(zone);
        PlatePool plates = new PlatePool(random);
        Map<UUID, Instant> slotBusyUntil = new HashMap<>();
        Map<UUID, List<Instant>> capacityExits = new HashMap<>();
        List<Object[]> paymentTimes = new ArrayList<>();
        List<Object[]> ticketTimes = new ArrayList<>();
        int totalCapacity = usable.stream().mapToInt(area -> area.getAreaType() == ParkingAreaType.CAPACITY_BASED
                ? area.getMaxCapacity() : slotsByArea.get(area.getId()).size()).sum();

        // Historical, completed sessions -------------------------------------------------------------------
        for (int dayOffset = days; dayOffset >= 0; dayOffset--) {
            LocalDate day = today.minusDays(dayOffset);
            double weekday = switch (day.getDayOfWeek()) {
                case SATURDAY -> 1.35;
                case SUNDAY -> 1.2;
                case FRIDAY -> 1.15;
                default -> 1.0;
            };
            double trend = 0.85 + 0.3 * (1.0 - dayOffset / (double) Math.max(1, days));
            int arrivals = (int) Math.round(Math.max(6, totalCapacity * 0.9) * weekday * trend * (0.85 + random.nextDouble() * 0.3));
            List<Instant> entryTimes = new ArrayList<>();
            for (int i = 0; i < arrivals; i++) {
                ZonedDateTime time = day.atStartOfDay(zone).plusHours(sampleHour(random)).plusMinutes(random.nextInt(60)).plusSeconds(random.nextInt(60));
                entryTimes.add(time.toInstant());
            }
            entryTimes.sort(null);
            for (Instant entry : entryTimes) {
                VehicleCategory category = sampleCategory(random);
                boolean electric = category != VehicleCategory.COMMERCIAL && random.nextDouble() < (category == VehicleCategory.FOUR_WHEELER ? 0.14 : 0.08);
                Duration stay = sampleStay(category, random);
                Instant exit = entry.plus(stay);
                if (!exit.isBefore(now.minus(Duration.ofMinutes(5)))) continue; // will be handled as live occupancy
                Placement placement = place(usable, slotsByArea, slotBusyUntil, capacityExits, category, electric, entry, exit, random);
                if (placement == null) continue; // facility full: vehicle turned away
                createHistorical(facility, entryStaff, exitStaff, placement, category, electric, plates.next(), entry, exit,
                        random, counters, paymentTimes, ticketTimes);
                if (counters.historical % 250 == 0) {
                    entityManager.flush();
                    entityManager.clear();
                    facility = facilityRepository.getReferenceById(facilityId);
                    entryStaff = userRepository.getReferenceById(entryStaff.getId());
                    exitStaff = userRepository.getReferenceById(exitStaff.getId());
                    usable = reload(usable);
                    slotsByArea.replaceAll((areaId, list) -> reloadSlots(list));
                }
            }
        }
        entityManager.flush();
        entityManager.clear();
        facility = facilityRepository.getReferenceById(facilityId);
        entryStaff = userRepository.getReferenceById(entryStaff.getId());

        // Live occupancy: vehicles currently parked --------------------------------------------------------
        Set<String> livePlates = new HashSet<>();
        for (ParkingArea snapshot : reload(usable)) {
            ParkingArea area = areaRepository.findByIdAndFacilityIdForUpdate(snapshot.getId(), facilityId).orElseThrow();
            VehicleCategory category = area.getSupportedCategories().contains(VehicleCategory.FOUR_WHEELER)
                    ? VehicleCategory.FOUR_WHEELER : area.getSupportedCategories().iterator().next();
            if (area.getAreaType() == ParkingAreaType.CAPACITY_BASED) {
                int free = area.getMaxCapacity() - area.getCurrentOccupancy();
                int target = (int) Math.floor(free * (0.45 + random.nextDouble() * 0.25));
                for (int i = 0; i < target; i++) {
                    area.reserveCapacity();
                    createActive(facility, entryStaff, area, null, category, false, uniquePlate(plates, livePlates), now, random, counters);
                }
            } else {
                List<ParkingSlot> available = slotRepository.findAllByAreaFacilityIdAndAreaIdAndStatus(facilityId, area.getId(), ParkingSlotStatus.AVAILABLE);
                int target = (int) Math.floor(available.size() * (0.5 + random.nextDouble() * 0.25));
                for (int i = 0; i < target; i++) {
                    ParkingSlot slot = slotRepository.findByIdAndFacilityIdForUpdate(available.get(i).getId(), facilityId).orElseThrow();
                    if (slot.getStatus() != ParkingSlotStatus.AVAILABLE) continue;
                    slot.setStatus(ParkingSlotStatus.OCCUPIED);
                    VehicleCategory slotCategory = slot.getSupportedCategories().isEmpty() || slot.getSupportedCategories().contains(category)
                            ? category : slot.getSupportedCategories().iterator().next();
                    boolean electric = slot.isSupportsEv() && random.nextDouble() < 0.6;
                    createActive(facility, entryStaff, area, slot, slotCategory, electric, uniquePlate(plates, livePlates), now, random, counters);
                }
            }
        }
        entityManager.flush();

        // Backdate generated timestamps on seeded rows only (entry time is set by @CreationTimestamp on insert).
        jdbcTemplate.batchUpdate("update parking_sessions set entry_time = ? where id = ?", counters.historicalEntryTimes);
        jdbcTemplate.batchUpdate("update parking_sessions set entry_time = ? where id = ?", counters.activeEntryTimes);
        jdbcTemplate.batchUpdate("update payments set payment_time = ? where id = ?", paymentTimes);
        jdbcTemplate.batchUpdate("update tickets set issued_at = ? where id = ?", ticketTimes);
        for (Object[] row : counters.activeTicketTimes) {
            jdbcTemplate.update("update tickets set issued_at = ? where id = ?", row);
        }
        for (Object[] row : counters.activePaymentTimes) {
            jdbcTemplate.update("update payments set payment_time = ? where id = ?", row);
        }

        entityManager.clear();

        String message = "Added " + counters.historical + " completed and " + counters.active + " live sessions with "
                + counters.payments + " payments over " + (days + 1) + " days.";
        log.info("Demo data for facility {}: {}", facilityId, message);
        return new Result(true, message, counters.areas, counters.slots, counters.rules, counters.features,
                counters.historical, counters.active, counters.payments);
    }

    // ---------------------------------------------------------------------------------------------------------

    private void createHistorical(Facility facility, User entryStaff, User exitStaff, Placement placement, VehicleCategory category,
                                  boolean electric, String plate, Instant entry, Instant exit, Random random, Counters counters,
                                  List<Object[]> paymentTimes, List<Object[]> ticketTimes) {
        Vehicle vehicle = vehicleRepository.save(new Vehicle(facility, category, electric, plate));
        Ticket ticket = ticketRepository.save(new Ticket(ticketNumber(entry, random)));
        ParkingSession session = new ParkingSession(facility, ticket, vehicle, placement.area, placement.slot, entryStaff);
        sessionRepository.save(session);
        counters.historicalEntryTimes.add(new Object[]{Timestamp.from(entry), session.getId()});
        BigDecimal charge = price(facility, placement.area, category, electric, Duration.between(entry, exit));
        session.complete(exitStaff, exit);
        session.setFinalCharge(charge);
        ticketTimes.add(new Object[]{Timestamp.from(entry), ticket.getId()});
        counters.historical++;

        if (random.nextDouble() < 0.008) {
            session.recordOverride(charge, "Demo: emergency vehicle released by duty manager");
            return;
        }
        PaymentMethod method = sampleMethod(random);
        boolean transfer = method == PaymentMethod.BANK_TRANSFER;
        Payment payment = new Payment(session, charge, transfer ? PaymentStatus.PENDING : PaymentStatus.COMPLETED, method,
                exitStaff, transfer ? "DMUTR" + (100000 + random.nextInt(899999)) : null);
        if (transfer) {
            payment.verify(exitStaff, exit.minusSeconds(30), "Demo: credit confirmed in bank statement");
        }
        paymentRepository.save(payment);
        paymentTimes.add(new Object[]{Timestamp.from(exit.minusSeconds(60 + random.nextInt(120))), payment.getId()});
        counters.payments++;
    }

    private void createActive(Facility facility, User entryStaff, ParkingArea area, ParkingSlot slot, VehicleCategory category,
                              boolean electric, String plate, Instant now, Random random, Counters counters) {
        Instant entry = now.minus(Duration.ofMinutes(10 + random.nextInt(category == VehicleCategory.COMMERCIAL ? 600 : 420)));
        Vehicle vehicle = vehicleRepository.save(new Vehicle(facility, category, electric, plate));
        Ticket ticket = ticketRepository.save(new Ticket(ticketNumber(entry, random)));
        ParkingSession session = new ParkingSession(facility, ticket, vehicle, area, slot, entryStaff);
        sessionRepository.save(session);
        counters.activeEntryTimes.add(new Object[]{Timestamp.from(entry), session.getId()});
        counters.activeTicketTimes.add(new Object[]{Timestamp.from(entry), ticket.getId()});
        counters.active++;
        // A few customers have already sent a bank transfer that the exit desk still has to verify.
        if (counters.pendingTransfers < 2 && random.nextDouble() < 0.12) {
            BigDecimal amount = price(facility, area, category, electric, Duration.between(entry, now));
            Payment pending = new Payment(session, amount, PaymentStatus.PENDING, PaymentMethod.BANK_TRANSFER, entryStaff,
                    "DMUTR" + (100000 + random.nextInt(899999)));
            paymentRepository.save(pending);
            counters.activePaymentTimes.add(new Object[]{Timestamp.from(now.minus(Duration.ofMinutes(3 + random.nextInt(20)))), pending.getId()});
            counters.pendingTransfers++;
            counters.payments++;
        }
    }

    private BigDecimal price(Facility facility, ParkingArea area, VehicleCategory category, boolean electric, Duration stay) {
        try {
            return pricingService.calculate(facility.getId(), area.getId(), category, electric, stay);
        } catch (RuntimeException exception) {
            // EV vehicle without an EV-specific rule: fall back to the standard rule for the category.
            return pricingService.calculate(facility.getId(), area.getId(), category, false, stay);
        }
    }

    private Placement place(List<ParkingArea> areas, Map<UUID, List<ParkingSlot>> slotsByArea, Map<UUID, Instant> slotBusyUntil,
                            Map<UUID, List<Instant>> capacityExits, VehicleCategory category, boolean electric,
                            Instant entry, Instant exit, Random random) {
        List<ParkingArea> candidates = new ArrayList<>(areas.stream().filter(area -> area.getSupportedCategories().contains(category)).toList());
        java.util.Collections.shuffle(candidates, random);
        for (ParkingArea area : candidates) {
            if (area.getAreaType() == ParkingAreaType.CAPACITY_BASED) {
                List<Instant> exits = capacityExits.computeIfAbsent(area.getId(), key -> new ArrayList<>());
                exits.removeIf(time -> !time.isAfter(entry));
                if (exits.size() < area.getMaxCapacity()) {
                    exits.add(exit);
                    return new Placement(area, null);
                }
            } else {
                for (ParkingSlot slot : slotsByArea.getOrDefault(area.getId(), List.of())) {
                    if (slot.getStatus() == ParkingSlotStatus.BLOCKED) continue;
                    if (electric && !slot.isSupportsEv() && !area.isSupportsEv()) continue;
                    Instant busy = slotBusyUntil.get(slot.getId());
                    if (busy == null || !busy.isAfter(entry)) {
                        slotBusyUntil.put(slot.getId(), exit.plus(Duration.ofMinutes(5)));
                        return new Placement(area, slot);
                    }
                }
            }
        }
        return null;
    }

    private List<ParkingArea> ensureLayout(Facility facility, Counters counters) {
        List<ParkingArea> existing = areaRepository.findAllByFacilityId(facility.getId());
        if (!existing.isEmpty()) return existing;
        List<ParkingArea> created = new ArrayList<>();
        created.add(slotArea(facility, "Level 1 · Cars", "C1-", 30, Set.of(VehicleCategory.FOUR_WHEELER), true, 6, counters));
        created.add(slotArea(facility, "Level 2 · Cars", "C2-", 24, Set.of(VehicleCategory.FOUR_WHEELER), false, 0, counters));
        created.add(slotArea(facility, "Commercial Dock", "T-", 6, Set.of(VehicleCategory.COMMERCIAL), false, 0, counters));
        ParkingArea bikes = new ParkingArea(facility, "Two-Wheeler Bay", ParkingAreaType.CAPACITY_BASED, 60);
        bikes.setSupportedCategories(Set.of(VehicleCategory.TWO_WHEELER));
        bikes.setSupportsEv(true);
        created.add(areaRepository.save(bikes));
        counters.areas += 4;
        return created;
    }

    private ParkingArea slotArea(Facility facility, String name, String prefix, int count, Set<VehicleCategory> categories,
                                 boolean ev, int evSlots, Counters counters) {
        ParkingArea area = new ParkingArea(facility, name, ParkingAreaType.SLOT_BASED, null);
        area.setSupportedCategories(categories);
        area.setSupportsEv(false);
        area = areaRepository.save(area);
        for (int i = 1; i <= count; i++) {
            ParkingSlot slot = new ParkingSlot(area, prefix + String.format("%02d", i));
            slot.setSupportedCategories(categories);
            slot.setSupportsEv(ev && i <= evSlots);
            slotRepository.save(slot);
            counters.slots++;
        }
        return area;
    }

    private void ensurePricing(Facility facility, List<ParkingArea> areas, Counters counters) {
        record Spec(VehicleCategory category, boolean ev, PricingModel model, String base, String hourly) {
        }
        List<Spec> specs = List.of(
                new Spec(VehicleCategory.TWO_WHEELER, false, PricingModel.HOURLY, "10.00", "10.00"),
                new Spec(VehicleCategory.TWO_WHEELER, true, PricingModel.HOURLY, "10.00", "12.00"),
                new Spec(VehicleCategory.FOUR_WHEELER, false, PricingModel.HOURLY, "20.00", "30.00"),
                new Spec(VehicleCategory.FOUR_WHEELER, true, PricingModel.HOURLY, "20.00", "40.00"),
                new Spec(VehicleCategory.COMMERCIAL, false, PricingModel.HOURLY, "50.00", "60.00"));
        for (Spec spec : specs) {
            boolean covered = areas.stream().allMatch(area -> !area.getSupportedCategories().contains(spec.category)
                    || pricingService.findEffectiveRule(facility.getId(), area.getId(), spec.category, spec.ev).isPresent());
            if (covered) continue;
            ruleRepository.save(new PricingRule(facility, null, spec.category, spec.ev, spec.model,
                    new BigDecimal(spec.base), new BigDecimal(spec.hourly), PaymentTiming.PAY_AT_EXIT));
            counters.rules++;
        }
        entityManager.flush();
    }

    private void ensureFeatures(Facility facility, List<ParkingArea> areas, Counters counters) {
        if (!featureRepository.findAllByFacilityId(facility.getId()).isEmpty()) return;
        ParkingArea level1 = areas.stream().filter(a -> a.getName().startsWith("Level 1")).findFirst().orElse(areas.get(0));
        ParkingArea level2 = areas.stream().filter(a -> a.getName().startsWith("Level 2")).findFirst().orElse(level1);
        ParkingArea bikes = areas.stream().filter(a -> a.getAreaType() == ParkingAreaType.CAPACITY_BASED).findFirst().orElse(level1);

        ParkingFeature ev = feature(facility, "EV Charging", FeatureCategory.EV_CHARGING, "Fast and slow chargers for electric cars and bikes.");
        location(ev, level1, "EV-01", "Level 1", "Zone A", "C1-01", null, FeatureLocationStatus.AVAILABLE, "{\"connectorType\":\"CCS2\",\"powerKw\":60}", 0);
        location(ev, level1, "EV-02", "Level 1", "Zone A", "C1-03", null, FeatureLocationStatus.IN_USE, "{\"connectorType\":\"TYPE_2\",\"powerKw\":22}", 1);
        location(ev, level1, "EV-03", "Level 1", "Zone A", "C1-05", null, FeatureLocationStatus.AVAILABLE, "{\"connectorType\":\"TYPE_2\",\"powerKw\":7.4}", 2);
        location(ev, bikes, "EV-B1", "Ground", "Bike bay, north wall", null, null, FeatureLocationStatus.OUT_OF_SERVICE, "{\"connectorType\":\"BHARAT_AC001\",\"powerKw\":3.3}", 3);

        ParkingFeature accessible = feature(facility, "Accessible Parking", FeatureCategory.ACCESSIBLE_PARKING, "Wide bays next to the lift lobby.");
        location(accessible, level1, "ACC-L1", "Level 1", "Lift lobby", "C1-29 to C1-30", null, FeatureLocationStatus.AVAILABLE, "{\"spaces\":2,\"nearElevator\":true}", 0);

        ParkingFeature covered = feature(facility, "Covered Parking", FeatureCategory.COVERED_PARKING, "Fully covered deck protected from sun and rain.");
        location(covered, level2, null, "Level 2", "Entire deck", null, null, FeatureLocationStatus.AVAILABLE, "{\"clearanceHeightM\":2.2}", 0);

        ParkingFeature cctv = feature(facility, "CCTV Surveillance", FeatureCategory.SECURITY_CAMERA, "24×7 recorded camera coverage.");
        location(cctv, level1, "CAM-01", "Level 1", "Entry ramp", null, null, FeatureLocationStatus.AVAILABLE, "{\"coverage\":\"Entry ramp and boom barrier\"}", 0);
        location(cctv, level1, "CAM-02", "Level 1", "Zone A", null, null, FeatureLocationStatus.AVAILABLE, "{\"coverage\":\"EV bays\"}", 1);
        location(cctv, level2, "CAM-03", "Level 2", "Centre", null, null, FeatureLocationStatus.AVAILABLE, "{\"coverage\":\"Level 2 deck\"}", 2);
        location(cctv, null, "CAM-04", "Ground", "Exit gate", null, null, FeatureLocationStatus.OUT_OF_SERVICE, "{\"coverage\":\"Exit lane\"}", 3);

        ParkingFeature restroom = feature(facility, "Restrooms", FeatureCategory.RESTROOM, null);
        location(restroom, level1, null, "Level 1", "Lift lobby", null, "Next to the lifts", FeatureLocationStatus.AVAILABLE, null, 0);

        for (ParkingFeature feature : List.of(ev, accessible, covered, cctv, restroom)) {
            featureRepository.save(feature);
            counters.features++;
        }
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

    private User staff(Facility facility, UserRole role, String username, String name) {
        return userRepository.findAllByFacilityId(facility.getId()).stream()
                .filter(user -> user.getRole() == role)
                .sorted((a, b) -> Boolean.compare(b.isActive(), a.isActive()))
                .findFirst()
                .orElseGet(() -> {
                    String unique = username;
                    int suffix = 1;
                    while (userRepository.findByUsername(unique).isPresent()) unique = username + "_" + (++suffix);
                    User user = new User(facility, unique, passwordEncoder.encode(UUID.randomUUID() + "!Aa1"),
                            role, name, role == UserRole.STAFF_ENTRY ? "Entry Gate" : "Exit Gate");
                    user.setActive(false);
                    return userRepository.save(user);
                });
    }

    private List<ParkingArea> reload(List<ParkingArea> areas) {
        List<ParkingArea> reloaded = new ArrayList<>();
        for (ParkingArea area : areas) reloaded.add(areaRepository.findById(area.getId()).orElseThrow());
        return reloaded;
    }

    private List<ParkingSlot> reloadSlots(List<ParkingSlot> slots) {
        List<ParkingSlot> reloaded = new ArrayList<>();
        for (ParkingSlot slot : slots) reloaded.add(slotRepository.findById(slot.getId()).orElseThrow());
        return reloaded;
    }

    private String ticketNumber(Instant entry, Random random) {
        String date = TICKET_DATE.format(entry.atZone(ZoneId.of("UTC")));
        String candidate;
        do {
            candidate = TICKET_PREFIX + date + "-" + Integer.toHexString(0x100000 + random.nextInt(0xEFFFFF)).toUpperCase();
        } while (ticketRepository.findByTicketNumber(candidate).isPresent());
        return candidate;
    }

    private static String uniquePlate(PlatePool plates, Set<String> used) {
        String plate;
        do {
            plate = plates.fresh();
        } while (!used.add(plate));
        return plate;
    }

    private static int sampleHour(Random random) {
        double total = 0;
        for (double weight : HOURLY_WEIGHTS) total += weight;
        double pick = random.nextDouble() * total;
        for (int hour = 0; hour < 24; hour++) {
            pick -= HOURLY_WEIGHTS[hour];
            if (pick <= 0) return hour;
        }
        return 12;
    }

    private static VehicleCategory sampleCategory(Random random) {
        double roll = random.nextDouble();
        if (roll < 0.36) return VehicleCategory.TWO_WHEELER;
        if (roll < 0.93) return VehicleCategory.FOUR_WHEELER;
        return VehicleCategory.COMMERCIAL;
    }

    private static Duration sampleStay(VehicleCategory category, Random random) {
        double median = switch (category) {
            case TWO_WHEELER -> 95;
            case FOUR_WHEELER -> 150;
            case COMMERCIAL -> 260;
        };
        double minutes = Math.exp(Math.log(median) + random.nextGaussian() * 0.7);
        minutes = Math.max(12, Math.min(minutes, 60 * 30));
        return Duration.ofMinutes((long) minutes);
    }

    private static PaymentMethod sampleMethod(Random random) {
        double roll = random.nextDouble();
        if (roll < 0.47) return PaymentMethod.UPI;
        if (roll < 0.76) return PaymentMethod.CASH;
        if (roll < 0.94) return PaymentMethod.CARD;
        return PaymentMethod.BANK_TRANSFER;
    }

    private record Placement(ParkingArea area, ParkingSlot slot) {
    }

    private static final class Counters {
        int areas;
        int slots;
        int rules;
        int features;
        int historical;
        int active;
        int payments;
        int pendingTransfers;
        final List<Object[]> activeTicketTimes = new ArrayList<>();
        final List<Object[]> activeEntryTimes = new ArrayList<>();
        final List<Object[]> historicalEntryTimes = new ArrayList<>();
        final List<Object[]> activePaymentTimes = new ArrayList<>();
    }

    /** Indian-format registration numbers with a pool of regulars who visit repeatedly. */
    private static final class PlatePool {
        private final Random random;
        private final List<String> regulars = new ArrayList<>();
        private final Set<String> issued = new LinkedHashSet<>();

        PlatePool(Random random) {
            this.random = random;
            for (int i = 0; i < 120; i++) regulars.add(fresh());
        }

        String next() {
            return random.nextDouble() < 0.35 ? regulars.get(random.nextInt(regulars.size())) : fresh();
        }

        String fresh() {
            String plate;
            do {
                String state = STATES[random.nextInt(STATES.length)];
                plate = state + String.format("%02d", 1 + random.nextInt(48)) + (char) ('A' + random.nextInt(26))
                        + (char) ('A' + random.nextInt(26)) + String.format("%04d", 1 + random.nextInt(9998));
            } while (!issued.add(plate) && issued.size() < 500_000);
            return plate;
        }
    }
}
