package com.parkassist;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class PayAtEntryWorkflowIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private com.parkassist.facility.repository.FacilityRepository facilityRepository;

    @Autowired
    private com.parkassist.auth.service.InvitationService invitationService;

    @Autowired
    private com.parkassist.parking.repository.ParkingSessionRepository sessionRepository;

    @Autowired
    private com.parkassist.payment.repository.PaymentRepository paymentRepository;

    @Autowired
    private org.springframework.jdbc.core.JdbcTemplate jdbcTemplate;

    @jakarta.persistence.PersistenceContext
    private jakarta.persistence.EntityManager entityManager;

    private void backdateEntryTime(UUID sessionId, int minutesAgo) {
        entityManager.flush();
        jdbcTemplate.update(
                "update parking_sessions set entry_time = ? where id = ?",
                java.sql.Timestamp.from(java.time.Instant.now().minus(java.time.Duration.ofMinutes(minutesAgo))),
                sessionId);
        entityManager.clear();
    }

    private void setupFacility(String adminUsername, String password) throws Exception {
        String invite = facilityRepository.count() > 0
                ? invitationService.createInvitation(new com.parkassist.auth.dto.CreateInvitationRequest(null, com.parkassist.auth.entity.UserRole.ADMIN, 72), "system").code()
                : null;
        String onboarding = invite != null ? """
                {"facilityName":"Pay At Entry Facility","facilityType":"MALL","address":"Test City","adminName":"Manager","username":"%s","password":"%s","invitationCode":"%s"}
                """.formatted(adminUsername, password, invite)
                : """
                {"facilityName":"Pay At Entry Facility","facilityType":"MALL","address":"Test City","adminName":"Manager","username":"%s","password":"%s"}
                """.formatted(adminUsername, password);
        mockMvc.perform(post("/auth/onboarding").contentType(MediaType.APPLICATION_JSON).content(onboarding))
                .andExpect(status().isCreated());
    }

    @Test
    void payAtEntryWorkflowEndToEnd() throws Exception {
        String adminUsername = "admin-pae-" + UUID.randomUUID();
        String password = "test-password-123";
        setupFacility(adminUsername, password);
        String adminToken = login(adminUsername, password);

        // 1. Create Parking Area and Slot
        String areaRequest = """
                {"name":"Ground Floor","areaType":"SLOT_BASED","maxCapacity":null,"supportsEv":false,"supportedCategories":["FOUR_WHEELER"],"featureIds":[]}
                """;
        var areaResult = mockMvc.perform(post("/parking-areas")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(areaRequest))
                .andExpect(status().isCreated()).andReturn();
        String areaId = JsonPath.read(areaResult.getResponse().getContentAsString(), "$.id");

        String slotRequest = """
                {"areaId":"%s","slotNumber":"G-01","supportsEv":false,"supportedCategories":["FOUR_WHEELER"],"featureIds":[]}
                """.formatted(areaId);
        mockMvc.perform(post("/slots").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(slotRequest))
                .andExpect(status().isCreated());

        // 2. Configure Pricing Rule with PAY_AT_ENTRY
        String pricingRuleRequest = """
                {"areaId":null,"vehicleCategory":"FOUR_WHEELER","supportsEv":false,"pricingModel":"FLAT","baseRate":60.00,"hourlyRate":null,"paymentTiming":"PAY_AT_ENTRY","slabs":[]}
                """;
        mockMvc.perform(post("/pricing-rules").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(pricingRuleRequest))
                .andExpect(status().isCreated());

        // 3. Create Entry and Exit Staff
        String entryUsername = "entry-pae-" + UUID.randomUUID();
        mockMvc.perform(post("/staff").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Entry Staff\",\"username\":\"%s\",\"password\":\"%s\",\"role\":\"STAFF_ENTRY\"}".formatted(entryUsername, password)))
                .andExpect(status().isCreated());
        String entryToken = login(entryUsername, password);

        String exitUsername = "exit-pae-" + UUID.randomUUID();
        mockMvc.perform(post("/staff").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Exit Staff\",\"username\":\"%s\",\"password\":\"%s\",\"role\":\"STAFF_EXIT\"}".formatted(exitUsername, password)))
                .andExpect(status().isCreated());
        String exitToken = login(exitUsername, password);

        // 4. Vehicle 1 arrives: Get recommendation and verify PAY_AT_ENTRY timing & price
        var recResult = mockMvc.perform(post("/parking/recommend").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"preference\":\"ANY\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recommendation.slotNumber").value("G-01"))
                .andExpect(jsonPath("$.recommendation.paymentTiming").value("PAY_AT_ENTRY"))
                .andExpect(jsonPath("$.recommendation.estimatedPrice").value(60.0))
                .andReturn();
        String slotId = JsonPath.read(recResult.getResponse().getContentAsString(), "$.recommendation.slotId");

        // 5. Create Vehicle & Assign
        var vehicleResult = mockMvc.perform(post("/vehicles").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"licensePlate\":\"PA-ENTRY-1\"}"))
                .andExpect(status().isCreated()).andReturn();
        String vehicleId = JsonPath.read(vehicleResult.getResponse().getContentAsString(), "$.id");

        String assignmentRequest = """
                {"vehicleId":"%s","areaId":"%s","slotId":"%s","preference":"ANY"}
                """.formatted(vehicleId, areaId, slotId);
        var assignResult = mockMvc.perform(post("/parking/assign").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON).content(assignmentRequest))
                .andExpect(status().isCreated()).andReturn();
        String assignmentId = JsonPath.read(assignResult.getResponse().getContentAsString(), "$.assignmentId");

        // 6. Create Session
        var entryResult = mockMvc.perform(post("/sessions").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assignmentId\":\"%s\"}".formatted(assignmentId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.paymentTiming").value("PAY_AT_ENTRY"))
                .andExpect(jsonPath("$.entryFee").value(60.0))
                .andReturn();
        String sessionId = JsonPath.read(entryResult.getResponse().getContentAsString(), "$.sessionId");
        String ticketNumber = JsonPath.read(entryResult.getResponse().getContentAsString(), "$.ticket.ticketNumber");

        // 7. Record Payment at Entry
        var paymentResult = mockMvc.perform(post("/payments").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sessionId\":\"%s\",\"paymentMethod\":\"UPI\"}".formatted(sessionId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amount").value(60.0))
                .andExpect(jsonPath("$.paymentStatus").value("COMPLETED"))
                .andExpect(jsonPath("$.paymentMethod").value("UPI"))
                .andReturn();
        String paymentId = JsonPath.read(paymentResult.getResponse().getContentAsString(), "$.id");

        // 8. Exit Staff looks up active ticket
        mockMvc.perform(get("/tickets/{ticketNumber}", ticketNumber).header("Authorization", "Bearer " + exitToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentTiming").value("PAY_AT_ENTRY"))
                .andExpect(jsonPath("$.paymentStatus").value("COMPLETED"))
                .andExpect(jsonPath("$.paymentMethod").value("UPI"))
                .andExpect(jsonPath("$.paymentId").value(paymentId))
                .andExpect(jsonPath("$.paidAmount").value(60.0));

        // 9. Exit Staff cannot collect payment again at exit
        mockMvc.perform(post("/sessions/{sessionId}/exit", sessionId).header("Authorization", "Bearer " + exitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentId\":null,\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().isConflict());

        // 10. Exit Staff completes exit with paymentId
        mockMvc.perform(post("/sessions/{sessionId}/exit", sessionId).header("Authorization", "Bearer " + exitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentId\":\"%s\",\"paymentMethod\":null}".formatted(paymentId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.amountPaid").value(60.0));

        // 11. Check Report revenue includes the Pay-at-Entry 60.00
        mockMvc.perform(get("/reports/summary").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.occupiedCapacity").value(0))
                .andExpect(jsonPath("$.availableCapacity").value(1))
                .andExpect(jsonPath("$.revenueToday").value(60.0));
    }

    @Test
    void payAtEntryWithInlinePaymentDuringSessionCreation() throws Exception {
        String adminUsername = "admin-inline-" + UUID.randomUUID();
        String password = "test-password-123";
        setupFacility(adminUsername, password);
        String adminToken = login(adminUsername, password);

        // Area & Slot
        String areaRequest = """
                {"name":"Main Lot","areaType":"SLOT_BASED","maxCapacity":null,"supportsEv":false,"supportedCategories":["FOUR_WHEELER"],"featureIds":[]}
                """;
        var areaResult = mockMvc.perform(post("/parking-areas").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(areaRequest))
                .andExpect(status().isCreated()).andReturn();
        String areaId = JsonPath.read(areaResult.getResponse().getContentAsString(), "$.id");

        String slotRequest = """
                {"areaId":"%s","slotNumber":"M-01","supportsEv":false,"supportedCategories":["FOUR_WHEELER"],"featureIds":[]}
                """.formatted(areaId);
        mockMvc.perform(post("/slots").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(slotRequest))
                .andExpect(status().isCreated());

        // Pricing Rule: PAY_AT_ENTRY 40.00 FLAT
        mockMvc.perform(post("/pricing-rules").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"areaId\":null,\"vehicleCategory\":\"FOUR_WHEELER\",\"supportsEv\":false,\"pricingModel\":\"FLAT\",\"baseRate\":40.00,\"hourlyRate\":null,\"paymentTiming\":\"PAY_AT_ENTRY\",\"slabs\":[]}"))
                .andExpect(status().isCreated());

        // Staff
        String entryUsername = "entry-inl-" + UUID.randomUUID();
        mockMvc.perform(post("/staff").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Entry Staff\",\"username\":\"%s\",\"password\":\"%s\",\"role\":\"STAFF_ENTRY\"}".formatted(entryUsername, password)))
                .andExpect(status().isCreated());
        String entryToken = login(entryUsername, password);

        String exitUsername = "exit-inl-" + UUID.randomUUID();
        mockMvc.perform(post("/staff").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Exit Staff\",\"username\":\"%s\",\"password\":\"%s\",\"role\":\"STAFF_EXIT\"}".formatted(exitUsername, password)))
                .andExpect(status().isCreated());
        String exitToken = login(exitUsername, password);

        // Vehicle & Assignment
        var vResult = mockMvc.perform(post("/vehicles").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"licensePlate\":\"INLINE-1\"}"))
                .andExpect(status().isCreated()).andReturn();
        String vehicleId = JsonPath.read(vResult.getResponse().getContentAsString(), "$.id");

        var recResult = mockMvc.perform(post("/parking/recommend").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"preference\":\"ANY\"}"))
                .andExpect(status().isOk()).andReturn();
        String slotId = JsonPath.read(recResult.getResponse().getContentAsString(), "$.recommendation.slotId");

        var assignResult = mockMvc.perform(post("/parking/assign").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleId\":\"%s\",\"areaId\":\"%s\",\"slotId\":\"%s\",\"preference\":\"ANY\"}".formatted(vehicleId, areaId, slotId)))
                .andExpect(status().isCreated()).andReturn();
        String assignmentId = JsonPath.read(assignResult.getResponse().getContentAsString(), "$.assignmentId");

        // Create Session with inline paymentMethod = CASH
        var entryResult = mockMvc.perform(post("/sessions").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assignmentId\":\"%s\",\"paymentMethod\":\"CASH\"}".formatted(assignmentId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.paymentTiming").value("PAY_AT_ENTRY"))
                .andExpect(jsonPath("$.payment.amount").value(40.0))
                .andExpect(jsonPath("$.payment.paymentStatus").value("COMPLETED"))
                .andExpect(jsonPath("$.payment.paymentMethod").value("CASH"))
                .andReturn();
        String sessionId = JsonPath.read(entryResult.getResponse().getContentAsString(), "$.sessionId");

        // Exit without passing paymentId explicitly (auto-resolves completed payment)
        mockMvc.perform(post("/sessions/{sessionId}/exit", sessionId).header("Authorization", "Bearer " + exitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentId\":null,\"paymentMethod\":null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.amountPaid").value(40.0));
    }

    @Test
    void payAtEntryWithEstimatedDurationHourlyOvertimeAndRefund() throws Exception {
        String adminUsername = "admin-hourly-" + UUID.randomUUID();
        String password = "test-password-123";
        setupFacility(adminUsername, password);
        String adminToken = login(adminUsername, password);

        // Area & 2 Slots
        String areaRequest = """
                {"name":"Hourly Lot","areaType":"SLOT_BASED","maxCapacity":null,"supportsEv":false,"supportedCategories":["FOUR_WHEELER"],"featureIds":[]}
                """;
        var areaResult = mockMvc.perform(post("/parking-areas").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(areaRequest))
                .andExpect(status().isCreated()).andReturn();
        String areaId = JsonPath.read(areaResult.getResponse().getContentAsString(), "$.id");

        mockMvc.perform(post("/slots").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"areaId\":\"%s\",\"slotNumber\":\"H-01\",\"supportsEv\":false,\"supportedCategories\":[\"FOUR_WHEELER\"],\"featureIds\":[]}".formatted(areaId)))
                .andExpect(status().isCreated());
        mockMvc.perform(post("/slots").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"areaId\":\"%s\",\"slotNumber\":\"H-02\",\"supportsEv\":false,\"supportedCategories\":[\"FOUR_WHEELER\"],\"featureIds\":[]}".formatted(areaId)))
                .andExpect(status().isCreated());

        // Pricing Rule: HOURLY Base 30, Hourly 20, PAY_AT_ENTRY
        mockMvc.perform(post("/pricing-rules").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"areaId\":null,\"vehicleCategory\":\"FOUR_WHEELER\",\"supportsEv\":false,\"pricingModel\":\"HOURLY\",\"baseRate\":30.00,\"hourlyRate\":20.00,\"paymentTiming\":\"PAY_AT_ENTRY\",\"slabs\":[]}"))
                .andExpect(status().isCreated());

        // Staff
        String entryUsername = "entry-hr-" + UUID.randomUUID();
        mockMvc.perform(post("/staff").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Entry Staff\",\"username\":\"%s\",\"password\":\"%s\",\"role\":\"STAFF_ENTRY\"}".formatted(entryUsername, password)))
                .andExpect(status().isCreated());
        String entryToken = login(entryUsername, password);

        String exitUsername = "exit-hr-" + UUID.randomUUID();
        mockMvc.perform(post("/staff").header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Exit Staff\",\"username\":\"%s\",\"password\":\"%s\",\"role\":\"STAFF_EXIT\"}".formatted(exitUsername, password)))
                .andExpect(status().isCreated());
        String exitToken = login(exitUsername, password);

        // ---------------- CASE 1: minimum period at entry, balance at exit ----------------
        // Entry collects the minimum chargeable period (1 billed hour = 30 + 20 = ₹50). The vehicle stays
        // 3h 45m (4 billed hours = 30 + 80 = ₹110), so ₹60 is collected at exit.
        var v1Result = mockMvc.perform(post("/vehicles").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"licensePlate\":\"OVERTIME-1\"}"))
                .andExpect(status().isCreated()).andReturn();
        String v1Id = JsonPath.read(v1Result.getResponse().getContentAsString(), "$.id");

        var rec1Result = mockMvc.perform(post("/parking/recommend").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"preference\":\"ANY\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recommendation.estimatedPrice").value(50.0))
                .andReturn();
        String s1Id = JsonPath.read(rec1Result.getResponse().getContentAsString(), "$.recommendation.slotId");

        var assign1Result = mockMvc.perform(post("/parking/assign").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleId\":\"%s\",\"areaId\":\"%s\",\"slotId\":\"%s\",\"preference\":\"ANY\"}".formatted(v1Id, areaId, s1Id)))
                .andExpect(status().isCreated()).andReturn();
        String a1Id = JsonPath.read(assign1Result.getResponse().getContentAsString(), "$.assignmentId");

        // A client-supplied expected duration is ignored: the entry fee is always the minimum period.
        var session1Result = mockMvc.perform(post("/sessions").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assignmentId\":\"%s\",\"paymentMethod\":\"UPI\",\"expectedDurationMinutes\":180}".formatted(a1Id)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.entryFee").value(50.0))
                .andExpect(jsonPath("$.payment.amount").value(50.0))
                .andExpect(jsonPath("$.licensePlate").value("OVERTIME-1"))
                .andExpect(jsonPath("$.areaName").value("Hourly Lot"))
                .andReturn();
        String session1Id = JsonPath.read(session1Result.getResponse().getContentAsString(), "$.sessionId");
        String ticket1 = JsonPath.read(session1Result.getResponse().getContentAsString(), "$.ticket.ticketNumber");

        backdateEntryTime(java.util.UUID.fromString(session1Id), 225);

        mockMvc.perform(get("/tickets/{ticketNumber}", ticket1).header("Authorization", "Bearer " + exitToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paidAmount").value(50.0))
                .andExpect(jsonPath("$.calculatedCharge").value(110.0))
                .andExpect(jsonPath("$.balanceDue").value(60.0))
                .andExpect(jsonPath("$.refundDue").value(0.0))
                .andExpect(jsonPath("$.exitAllowed").value(false));

        // Exit without payment is refused while a balance is due
        mockMvc.perform(post("/sessions/{sessionId}/exit", session1Id).header("Authorization", "Bearer " + exitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentId\":null,\"paymentMethod\":null}"))
                .andExpect(status().isConflict());

        mockMvc.perform(post("/sessions/{sessionId}/exit", session1Id).header("Authorization", "Bearer " + exitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentId\":null,\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.amountPaid").value(110.0))
                .andExpect(jsonPath("$.refundAmount").value(0.0))
                .andExpect(jsonPath("$.totalActualCharge").value(110.0));

        // ---------------- CASE 2: legacy prepaid session refunded on early exit ----------------
        // Sessions created before this change could be prepaid for an estimated stay (here 3 h = ₹90).
        // Leaving after 1h 15m (2 billed hours = ₹70) still records the ₹20 refund.
        var v2Result = mockMvc.perform(post("/vehicles").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"licensePlate\":\"REFUND-1\"}"))
                .andExpect(status().isCreated()).andReturn();
        String v2Id = JsonPath.read(v2Result.getResponse().getContentAsString(), "$.id");

        var rec2Result = mockMvc.perform(post("/parking/recommend").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"preference\":\"ANY\"}"))
                .andExpect(status().isOk())
                .andReturn();
        String s2Id = JsonPath.read(rec2Result.getResponse().getContentAsString(), "$.recommendation.slotId");

        var assign2Result = mockMvc.perform(post("/parking/assign").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleId\":\"%s\",\"areaId\":\"%s\",\"slotId\":\"%s\",\"preference\":\"ANY\"}".formatted(v2Id, areaId, s2Id)))
                .andExpect(status().isCreated()).andReturn();
        String a2Id = JsonPath.read(assign2Result.getResponse().getContentAsString(), "$.assignmentId");

        var session2Result = mockMvc.perform(post("/sessions").header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assignmentId\":\"%s\"}".formatted(a2Id)))
                .andExpect(status().isCreated())
                .andReturn();
        String session2Id = JsonPath.read(session2Result.getResponse().getContentAsString(), "$.sessionId");
        String ticket2 = JsonPath.read(session2Result.getResponse().getContentAsString(), "$.ticket.ticketNumber");

        UUID s2Uuid = UUID.fromString(session2Id);
        var s2Entity = sessionRepository.findById(s2Uuid).orElseThrow();
        s2Entity.setEstimatedDurationMinutes(180);
        s2Entity.setUpfrontPaidAmount(new java.math.BigDecimal("90.00"));
        sessionRepository.saveAndFlush(s2Entity);
        paymentRepository.saveAndFlush(new com.parkassist.payment.entity.Payment(s2Entity, new java.math.BigDecimal("90.00"),
                com.parkassist.payment.entity.PaymentStatus.COMPLETED, com.parkassist.payment.entity.PaymentMethod.CARD));
        // Legacy payment predates the exit by more than the grace period
        entityManager.flush();
        jdbcTemplate.update("update payments set payment_time = now() - interval '74 minutes' where session_id = ?", s2Uuid);
        backdateEntryTime(s2Uuid, 75);

        mockMvc.perform(get("/tickets/{ticketNumber}", ticket2).header("Authorization", "Bearer " + exitToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paidAmount").value(90.0))
                .andExpect(jsonPath("$.calculatedCharge").value(70.0))
                .andExpect(jsonPath("$.balanceDue").value(0.0))
                .andExpect(jsonPath("$.refundDue").value(20.0))
                .andExpect(jsonPath("$.estimatedDurationMinutes").value(180));

        mockMvc.perform(post("/sessions/{sessionId}/exit", session2Id).header("Authorization", "Bearer " + exitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentId\":null,\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().isConflict());

        mockMvc.perform(post("/sessions/{sessionId}/exit", session2Id).header("Authorization", "Bearer " + exitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentId\":null,\"paymentMethod\":null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.amountPaid").value(70.0))
                .andExpect(jsonPath("$.refundAmount").value(20.0))
                .andExpect(jsonPath("$.totalActualCharge").value(70.0));
    }

    private String login(String username, String password) throws Exception {
        var result = mockMvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(("{\"username\":\"%s\",\"password\":\"%s\"}").formatted(username, password)))
                .andExpect(status().isOk()).andReturn();
        return JsonPath.read(result.getResponse().getContentAsString(), "$.token");
    }
}
