package com.parkassist;

import com.jayway.jsonpath.JsonPath;
import com.parkassist.demo.DemoDataService;
import com.parkassist.parking.entity.ParkingSessionStatus;
import com.parkassist.parking.entity.ParkingSlotStatus;
import com.parkassist.parking.repository.ParkingSessionRepository;
import com.parkassist.parking.repository.ParkingSlotRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End-to-end coverage for the entry/exit, payment-configuration, feature-location, analytics and demo-data
 * enhancements.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class EnhancementsIntegrationTests {
    private static final String PASSWORD = "test-password-123";

    @Autowired private MockMvc mockMvc;
    @Autowired private com.parkassist.facility.repository.FacilityRepository facilityRepository;
    @Autowired private com.parkassist.auth.service.InvitationService invitationService;
    @Autowired private ParkingSessionRepository sessionRepository;
    @Autowired private ParkingSlotRepository slotRepository;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private DemoDataService demoDataService;
    @jakarta.persistence.PersistenceContext private jakarta.persistence.EntityManager entityManager;

    private String adminToken;
    private String entryToken;
    private String exitToken;
    private String facilityId;
    private String areaId;

    // ------------------------------------------------------------------------------------------------------
    // Entry: registration validation and duplicate prevention
    // ------------------------------------------------------------------------------------------------------

    @Test
    void entryRequiresValidRegistrationAndBlocksDuplicateActiveVehicle() throws Exception {
        setup("PAY_AT_EXIT", 3);

        // Missing registration number
        mockMvc.perform(post("/vehicles").header("Authorization", bearer(entryToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false}"))
                .andExpect(status().isBadRequest());
        // Invalid format: no digits / illegal characters
        mockMvc.perform(post("/vehicles").header("Authorization", bearer(entryToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"licensePlate\":\"ABC*\"}"))
                .andExpect(status().isUnprocessableEntity());

        String ticket = enter("mh12 ab 1234");
        // Stored in display form, server-assigned entry time
        mockMvc.perform(get("/tickets/lookup").param("query", ticket).header("Authorization", bearer(exitToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.licensePlate").value("MH12 AB 1234"))
                .andExpect(jsonPath("$.areaName").value("Main Deck"))
                .andExpect(jsonPath("$.slotNumber").exists())
                .andExpect(jsonPath("$.tariff", containsString("/hour")));

        // Same vehicle written differently is still recognised as already parked
        mockMvc.perform(post("/vehicles").header("Authorization", bearer(entryToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"licensePlate\":\"MH-12-AB-1234\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_ACTIVE_ENTRY"))
                .andExpect(jsonPath("$.message", containsString(ticket)));

        // Lookup by registration in any format
        mockMvc.perform(get("/tickets/lookup").param("query", "mh-12-ab-1234").header("Authorization", bearer(exitToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ticketNumber").value(ticket));
        mockMvc.perform(get("/tickets/lookup").param("query", "ZZ99ZZ9999").header("Authorization", bearer(exitToken)))
                .andExpect(status().isNotFound());
    }

    @Test
    void entryTimeIsServerGeneratedAndCannotBeSupplied() throws Exception {
        setup("PAY_AT_EXIT", 2);
        Instant before = Instant.now().minusSeconds(2);
        String sessionJson = enterJson("KA05MJ4321", "{\"entryTime\":\"2020-01-01T00:00:00Z\",\"expectedDurationMinutes\":600}");
        Instant entry = Instant.parse(JsonPath.read(sessionJson, "$.entryTime"));
        assertTrue(entry.isAfter(before), "entry time must come from the server clock");
        assertEquals("KA05MJ4321", JsonPath.read(sessionJson, "$.licensePlate"));
        assertEquals("Main Deck", JsonPath.read(sessionJson, "$.areaName"));
        assertTrue(((String) JsonPath.read(sessionJson, "$.ticket.ticketNumber")).startsWith("PA-"));
    }

    // ------------------------------------------------------------------------------------------------------
    // Payment configuration
    // ------------------------------------------------------------------------------------------------------

    @Test
    void paymentSettingsAreValidatedEncryptedAndAdminOnly() throws Exception {
        setup("PAY_AT_EXIT", 1);

        // Enabling bank transfer requires details
        mockMvc.perform(put("/payment-settings/BANK_TRANSFER").header("Authorization", bearer(adminToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":true}"))
                .andExpect(status().isUnprocessableEntity());
        // Invalid IFSC
        mockMvc.perform(put("/payment-settings/BANK_TRANSFER").header("Authorization", bearer(adminToken))
                        .contentType(MediaType.APPLICATION_JSON).content(bankJson("HDFC1234567", "50100234567890")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message", containsString("IFSC")));
        // Invalid account number
        mockMvc.perform(put("/payment-settings/BANK_TRANSFER").header("Authorization", bearer(adminToken))
                        .contentType(MediaType.APPLICATION_JSON).content(bankJson("HDFC0001234", "12AB")))
                .andExpect(status().isUnprocessableEntity());

        enableBankTransfer();

        // Stored encrypted; only last four digits in clear
        String stored = jdbcTemplate.queryForObject("select account_number_encrypted from facility_payment_methods where facility_id = ?::uuid and payment_method = 'BANK_TRANSFER'",
                String.class, facilityId);
        assertFalse(stored.contains("50100234567890"));
        assertTrue(stored.startsWith("v1:"));

        mockMvc.perform(get("/payment-settings").header("Authorization", bearer(adminToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.method=='BANK_TRANSFER')].accountNumber").value("50100234567890"))
                .andExpect(jsonPath("$[?(@.method=='BANK_TRANSFER')].accountNumberMasked").value("•••• 7890"));
        mockMvc.perform(get("/payment-settings").header("Authorization", bearer(exitToken)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/payment-settings/available").header("Authorization", bearer(exitToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.method=='BANK_TRANSFER')].payee.ifscCode").value("HDFC0001234"));

        // Updating without re-entering the account number keeps it
        mockMvc.perform(put("/payment-settings/BANK_TRANSFER").header("Authorization", bearer(adminToken))
                        .contentType(MediaType.APPLICATION_JSON).content(bankJson("HDFC0001234", "")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountNumber").value("50100234567890"));

        // Audit trail never contains the full account number
        flushAndClear();
        Integer leaked = jdbcTemplate.queryForObject("select count(*) from audit_logs where notes like '%50100234567890%'", Integer.class);
        assertEquals(0, leaked);
        Integer audited = jdbcTemplate.queryForObject("select count(*) from audit_logs where facility_id = ?::uuid and action_type = 'PAYMENT_CONFIG_UPDATED'",
                Integer.class, facilityId);
        assertTrue(audited >= 2);
    }

    @Test
    void disabledMethodIsRejectedAndLastMethodCannotBeDisabled() throws Exception {
        setup("PAY_AT_EXIT", 1);
        for (String method : List.of("UPI", "CARD", "OTHER")) {
            mockMvc.perform(put("/payment-settings/" + method).header("Authorization", bearer(adminToken))
                            .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":false}"))
                    .andExpect(status().isOk());
        }
        mockMvc.perform(put("/payment-settings/CASH").header("Authorization", bearer(adminToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":false}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message", containsString("At least one")));

        String ticket = enter("TN09XY5555");
        String sessionId = lookup(ticket, "$.sessionId");
        mockMvc.perform(post("/sessions/{id}/exit", sessionId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"paymentMethod\":\"UPI\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("PAYMENT_METHOD_DISABLED"));
        mockMvc.perform(post("/sessions/{id}/exit", sessionId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().isOk());
    }

    // ------------------------------------------------------------------------------------------------------
    // Exit: bank transfer verification, unpaid balance, admin override, duplicate exit
    // ------------------------------------------------------------------------------------------------------

    @Test
    void bankTransferStaysPendingUntilVerified() throws Exception {
        setup("PAY_AT_EXIT", 2);
        enableBankTransfer();
        String ticket = enter("DL3CAF0001");
        String sessionId = lookup(ticket, "$.sessionId");
        backdate(sessionId, 130); // 3 billed hours: 20 + 3*30 = 110

        mockMvc.perform(get("/tickets/lookup").param("query", ticket).header("Authorization", bearer(exitToken)))
                .andExpect(jsonPath("$.calculatedCharge").value(110.0))
                .andExpect(jsonPath("$.balanceDue").value(110.0))
                .andExpect(jsonPath("$.actualDurationMinutes").value(130))
                .andExpect(jsonPath("$.exitAllowed").value(false));

        // Reference is mandatory
        mockMvc.perform(post("/payments").header("Authorization", bearer(exitToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sessionId\":\"%s\",\"paymentMethod\":\"BANK_TRANSFER\"}".formatted(sessionId)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("TRANSACTION_REFERENCE_REQUIRED"));

        String paymentJson = mockMvc.perform(post("/payments").header("Authorization", bearer(exitToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sessionId\":\"%s\",\"paymentMethod\":\"BANK_TRANSFER\",\"transactionReference\":\"utr998877\"}".formatted(sessionId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.paymentStatus").value("PENDING"))
                .andExpect(jsonPath("$.amount").value(110.0))
                .andExpect(jsonPath("$.transactionReference").value("UTR998877"))
                .andReturn().getResponse().getContentAsString();
        String paymentId = JsonPath.read(paymentJson, "$.id");

        // Selecting bank transfer does not settle the session
        mockMvc.perform(get("/tickets/lookup").param("query", ticket).header("Authorization", bearer(exitToken)))
                .andExpect(jsonPath("$.paidAmount").value(0.0))
                .andExpect(jsonPath("$.pendingAmount").value(110.0))
                .andExpect(jsonPath("$.balanceDue").value(0.0))
                .andExpect(jsonPath("$.exitAllowed").value(false))
                .andExpect(jsonPath("$.exitBlockedReason", containsString("awaiting verification")));
        mockMvc.perform(post("/sessions/{id}/exit", sessionId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isConflict());
        // No double collection while a transfer is pending
        mockMvc.perform(post("/payments").header("Authorization", bearer(exitToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sessionId\":\"%s\",\"paymentMethod\":\"CASH\"}".formatted(sessionId)))
                .andExpect(status().isConflict());

        mockMvc.perform(get("/payments/pending").header("Authorization", bearer(adminToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].ticketNumber").value(ticket));
        mockMvc.perform(get("/payments/pending").header("Authorization", bearer(entryToken)))
                .andExpect(status().isForbidden());

        // Rejection needs a reason
        mockMvc.perform(post("/payments/{id}/verify", paymentId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approved\":false}"))
                .andExpect(status().isUnprocessableEntity());
        mockMvc.perform(post("/payments/{id}/verify", paymentId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approved\":true,\"note\":\"Seen in statement\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentStatus").value("COMPLETED"))
                .andExpect(jsonPath("$.verifiedBy").exists());
        mockMvc.perform(post("/payments/{id}/verify", paymentId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approved\":true}"))
                .andExpect(status().isConflict());

        mockMvc.perform(post("/sessions/{id}/exit", sessionId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amountPaid").value(110.0))
                .andExpect(jsonPath("$.totalActualCharge").value(110.0));

        // Reference cannot be reused for another session
        String ticket2 = enter("DL3CAF0002");
        mockMvc.perform(post("/payments").header("Authorization", bearer(exitToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sessionId\":\"%s\",\"paymentMethod\":\"BANK_TRANSFER\",\"transactionReference\":\"UTR998877\"}"
                                .formatted(lookup(ticket2, "$.sessionId"))))
                .andExpect(status().isConflict());

        flushAndClear();
        List<String> actions = jdbcTemplate.queryForList("select action_type from audit_logs where facility_id = ?::uuid", String.class, facilityId);
        assertTrue(actions.contains("PAYMENT_PENDING"));
        assertTrue(actions.contains("PAYMENT_VERIFIED"));
        assertTrue(actions.contains("EXIT_COMPLETED"));
    }

    @Test
    void unpaidExitNeedsAdminOverrideAndCannotExitTwice() throws Exception {
        setup("PAY_AT_EXIT", 2);
        String ticket = enter("GJ01KK7777");
        String sessionId = lookup(ticket, "$.sessionId");
        String slotId = jdbcTemplate.queryForObject("select slot_id::text from parking_sessions where id = ?::uuid", String.class, sessionId);

        mockMvc.perform(post("/sessions/{id}/exit", sessionId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("Unpaid balance")));
        // Staff cannot override
        mockMvc.perform(post("/sessions/{id}/override-exit", sessionId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Customer wallet stolen, manager approved\"}"))
                .andExpect(status().isForbidden());
        // Reason is required
        mockMvc.perform(post("/sessions/{id}/override-exit", sessionId).header("Authorization", bearer(adminToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"ok\"}"))
                .andExpect(status().isBadRequest());
        // Admins can look up sessions to authorise
        mockMvc.perform(get("/tickets/lookup").param("query", ticket).header("Authorization", bearer(adminToken)))
                .andExpect(status().isOk());
        mockMvc.perform(post("/sessions/{id}/override-exit", sessionId).header("Authorization", bearer(adminToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Customer wallet stolen, manager approved\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.overridden").value(true))
                .andExpect(jsonPath("$.waivedAmount").value(50.0));

        assertEquals(ParkingSlotStatus.AVAILABLE, slotRepository.findById(UUID.fromString(slotId)).orElseThrow().getStatus());
        var session = sessionRepository.findById(UUID.fromString(sessionId)).orElseThrow();
        assertEquals(ParkingSessionStatus.COMPLETED, session.getStatus());
        assertEquals(0, session.getWaivedAmount().compareTo(new java.math.BigDecimal("50.00")));

        // Duplicate exit processing is refused, with a clear message
        mockMvc.perform(post("/sessions/{id}/exit", sessionId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().is4xxClientError())
                .andExpect(jsonPath("$.message", containsString("already exited")));
        mockMvc.perform(get("/tickets/lookup").param("query", ticket).header("Authorization", bearer(exitToken)))
                .andExpect(status().is4xxClientError())
                .andExpect(jsonPath("$.message", containsString("already closed")));

        flushAndClear();
        Integer overrides = jdbcTemplate.queryForObject("select count(*) from audit_logs where facility_id = ?::uuid and action_type = 'EXIT_OVERRIDE' and notes like '%wallet stolen%'",
                Integer.class, facilityId);
        assertEquals(1, overrides);
        // The vehicle can enter again once it has left
        enter("GJ01KK7777");
    }

    @Test
    void exitQuoteStaysStableDuringGracePeriodAfterPayment() throws Exception {
        setup("PAY_AT_EXIT", 1);
        String ticket = enter("UP16BB1212");
        String sessionId = lookup(ticket, "$.sessionId");
        backdate(sessionId, 50); // 1 billed hour = 50
        mockMvc.perform(post("/payments").header("Authorization", bearer(exitToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sessionId\":\"%s\",\"paymentMethod\":\"UPI\"}".formatted(sessionId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amount").value(50.0));
        // 15 more minutes pass after payment: without grace this would be 2 billed hours
        backdate(sessionId, 64);
        flushAndClear();
        jdbcTemplate.update("update payments set payment_time = now() - interval '14 minutes' where session_id = ?::uuid", sessionId);
        flushAndClear();
        mockMvc.perform(get("/tickets/lookup").param("query", ticket).header("Authorization", bearer(exitToken)))
                .andExpect(jsonPath("$.calculatedCharge").value(50.0))
                .andExpect(jsonPath("$.exitAllowed").value(true));
        mockMvc.perform(post("/sessions/{id}/exit", sessionId).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isOk());
    }

    // ------------------------------------------------------------------------------------------------------
    // Features with locations
    // ------------------------------------------------------------------------------------------------------

    @Test
    void featuresSupportCategoriesLocationsAndDeletion() throws Exception {
        setup("PAY_AT_EXIT", 1);
        // EV charging needs connector and power per point
        mockMvc.perform(post("/parking-features").header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"featureName":"EV Charging","category":"EV_CHARGING","locations":[
                                  {"identifier":"EV-01","areaId":"%s","floorLevel":"Level 1","attributes":{"powerKw":22}}]}
                                """.formatted(areaId)))
                .andExpect(status().isUnprocessableEntity());
        // Duplicate identifiers rejected
        mockMvc.perform(post("/parking-features").header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"featureName":"EV Charging","category":"EV_CHARGING","locations":[
                                  {"identifier":"EV-01","floorLevel":"L1","attributes":{"connectorType":"CCS2","powerKw":60}},
                                  {"identifier":"ev-01","floorLevel":"L1","attributes":{"connectorType":"CCS2","powerKw":60}}]}
                                """))
                .andExpect(status().isUnprocessableEntity());

        String created = mockMvc.perform(post("/parking-features").header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"featureName":"EV Charging","category":"EV_CHARGING","description":"Fast chargers",
                                 "locations":[
                                  {"identifier":"EV-01","areaId":"%s","floorLevel":"Level 1","zone":"Zone A","slotReference":"S-01",
                                   "status":"AVAILABLE","attributes":{"connectorType":"CCS2","powerKw":60}},
                                  {"identifier":"EV-02","floorLevel":"Level 1","zone":"Zone B","status":"OUT_OF_SERVICE",
                                   "attributes":{"connectorType":"TYPE_2","powerKw":"22"}}]}
                                """.formatted(areaId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.category").value("EV_CHARGING"))
                .andExpect(jsonPath("$.locations", hasSize(2)))
                .andExpect(jsonPath("$.locations[0].areaName").value("Main Deck"))
                .andExpect(jsonPath("$.locations[0].attributes.powerKw").value(60))
                .andExpect(jsonPath("$.locations[0].position", containsString("EV-01")))
                .andExpect(jsonPath("$.availableLocations").value(1))
                .andReturn().getResponse().getContentAsString();
        String featureId = JsonPath.read(created, "$.id");

        // Staff can see feature locations
        mockMvc.perform(get("/parking-features").header("Authorization", bearer(entryToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].locations[1].identifier").value("EV-02"));

        mockMvc.perform(put("/parking-features/{id}", featureId).header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"featureName":"EV Charging Hub","category":"EV_CHARGING","status":"MAINTENANCE",
                                 "locations":[{"identifier":"EV-09","zone":"Roof","attributes":{"connectorType":"CHADEMO","powerKw":50}}]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.featureName").value("EV Charging Hub"))
                .andExpect(jsonPath("$.status").value("MAINTENANCE"))
                .andExpect(jsonPath("$.locations", hasSize(1)));

        // Legacy name-only create still works
        mockMvc.perform(post("/parking-features").header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"featureName\":\"Valet\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.category").value("OTHER"))
                .andExpect(jsonPath("$.status").value("ACTIVE"));

        mockMvc.perform(delete("/parking-features/{id}", featureId).header("Authorization", bearer(entryToken)))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/parking-features/{id}", featureId).header("Authorization", bearer(adminToken)))
                .andExpect(status().isOk());
        Integer remaining = jdbcTemplate.queryForObject("select count(*) from feature_locations where feature_id = ?::uuid", Integer.class, featureId);
        assertEquals(0, remaining);

        // Deleting an area keeps feature locations but detaches them
        String locJson = mockMvc.perform(post("/parking-features").header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"featureName":"Restrooms","category":"RESTROOM","locations":[{"areaId":"%s","description":"Lift lobby"}]}
                                """.formatted(areaId)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String spareArea = createArea("Spare Deck", 0);
        jdbcTemplate.update("update feature_locations set area_id = ?::uuid where feature_id = ?::uuid", spareArea, JsonPath.read(locJson, "$.id"));
        mockMvc.perform(delete("/parking-areas/{id}", spareArea).header("Authorization", bearer(adminToken)))
                .andExpect(status().isOk());
        Integer detached = jdbcTemplate.queryForObject("select count(*) from feature_locations where feature_id = ?::uuid and area_id is null",
                Integer.class, (String) JsonPath.read(locJson, "$.id"));
        assertEquals(1, detached);
    }

    // ------------------------------------------------------------------------------------------------------
    // Analytics and reports
    // ------------------------------------------------------------------------------------------------------

    @Test
    void analyticsReflectRecordedSessionsAndPayments() throws Exception {
        setup("PAY_AT_EXIT", 4);
        String t1 = enter("MH01AA1001");
        String s1 = lookup(t1, "$.sessionId");
        backdate(s1, 150); // 3 h -> 20 + 90 = 110
        mockMvc.perform(post("/sessions/{id}/exit", s1).header("Authorization", bearer(exitToken))
                .contentType(MediaType.APPLICATION_JSON).content("{\"paymentMethod\":\"UPI\"}")).andExpect(status().isOk());
        String t2 = enter("MH01AA1002");
        String s2 = lookup(t2, "$.sessionId");
        mockMvc.perform(post("/sessions/{id}/exit", s2).header("Authorization", bearer(exitToken))
                .contentType(MediaType.APPLICATION_JSON).content("{\"paymentMethod\":\"CASH\"}")).andExpect(status().isOk());
        enter("MH01AA1003"); // still parked

        String tz = ZoneId.systemDefault().getId();
        mockMvc.perform(get("/reports/analytics").param("tz", tz).header("Authorization", bearer(adminToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kpis.netRevenue").value(160.0))
                .andExpect(jsonPath("$.kpis.transactions").value(2))
                .andExpect(jsonPath("$.kpis.entries").value(3))
                .andExpect(jsonPath("$.kpis.exits").value(2))
                .andExpect(jsonPath("$.kpis.activeNow").value(1))
                .andExpect(jsonPath("$.kpis.capacity").value(4))
                .andExpect(jsonPath("$.kpis.occupiedNow").value(1))
                .andExpect(jsonPath("$.series", hasSize(30)))
                .andExpect(jsonPath("$.hourly", hasSize(24)))
                .andExpect(jsonPath("$.heatmap", hasSize(168)))
                .andExpect(jsonPath("$.paymentMix", hasSize(2)))
                .andExpect(jsonPath("$.categoryMix[?(@.category=='FOUR_WHEELER')].entries").value(3))
                .andExpect(jsonPath("$.occupancyByArea[0].areaName").value("Main Deck"));

        // Filters narrow the data
        mockMvc.perform(get("/reports/analytics").param("tz", tz).param("paymentMethod", "UPI").header("Authorization", bearer(adminToken)))
                .andExpect(jsonPath("$.kpis.netRevenue").value(110.0));
        mockMvc.perform(get("/reports/analytics").param("tz", tz).param("vehicleCategory", "TWO_WHEELER").header("Authorization", bearer(adminToken)))
                .andExpect(jsonPath("$.kpis.entries").value(0))
                .andExpect(jsonPath("$.kpis.netRevenue").value(0.0));
        mockMvc.perform(get("/reports/analytics").param("from", "2026-01-10").param("to", "2026-01-01").header("Authorization", bearer(adminToken)))
                .andExpect(status().isUnprocessableEntity());
        mockMvc.perform(get("/reports/analytics").param("tz", "Mars/Olympus").header("Authorization", bearer(adminToken)))
                .andExpect(status().isUnprocessableEntity());
        mockMvc.perform(get("/reports/analytics").header("Authorization", bearer(entryToken)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/reports/sessions").param("tz", tz).param("size", "2").header("Authorization", bearer(adminToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.items", hasSize(2)));
        mockMvc.perform(get("/reports/sessions").param("tz", tz).param("search", "aa1001").header("Authorization", bearer(adminToken)))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].charge").value(110.0))
                .andExpect(jsonPath("$.items[0].paid").value(110.0))
                .andExpect(jsonPath("$.items[0].paymentMethods").value("UPI"));
        mockMvc.perform(get("/reports/summary").header("Authorization", bearer(adminToken)))
                .andExpect(jsonPath("$.revenueToday").value(160.0));
    }

    // ------------------------------------------------------------------------------------------------------
    // Demo data
    // ------------------------------------------------------------------------------------------------------

    @Test
    void demoSeederCreatesConsistentDataOnceAndNeverTouchesExistingRecords() throws Exception {
        setup("PAY_AT_EXIT", 6);
        // An existing real vehicle stays parked and its slot must not be reused
        String realTicket = enter("KL07RR0001");
        String realSlot = jdbcTemplate.queryForObject("select slot_id::text from parking_sessions s join tickets t on t.id = s.ticket_id where t.ticket_number = ?",
                String.class, realTicket);

        DemoDataService.Result result = demoDataService.seed(UUID.fromString(facilityId), 14, 7L, ZoneId.of("Asia/Kolkata"));
        assertTrue(result.seeded());
        assertEquals(0, result.areasCreated(), "existing layout is reused");
        assertTrue(result.historicalSessions() > 20);
        assertTrue(result.activeSessions() > 0);

        // Slot status matches active sessions exactly
        Integer occupiedSlots = jdbcTemplate.queryForObject("select count(*) from parking_slots s join parking_areas a on a.id = s.area_id where a.facility_id = ?::uuid and s.status = 'OCCUPIED'",
                Integer.class, facilityId);
        Integer activeSlotSessions = jdbcTemplate.queryForObject("select count(*) from parking_sessions where facility_id = ?::uuid and status = 'ACTIVE' and slot_id is not null",
                Integer.class, facilityId);
        assertEquals(occupiedSlots, activeSlotSessions);
        Integer onRealSlot = jdbcTemplate.queryForObject("select count(*) from parking_sessions where slot_id = ?::uuid and status = 'ACTIVE'", Integer.class, realSlot);
        assertEquals(1, onRealSlot);
        // History is in the past, closed and priced
        Integer badRows = jdbcTemplate.queryForObject("""
                select count(*) from parking_sessions s join tickets t on t.id = s.ticket_id
                where s.facility_id = ?::uuid and t.ticket_number like 'DM-%' and s.status = 'COMPLETED'
                  and (s.exit_time <= s.entry_time or s.exit_time > now() or s.final_charge is null)
                """, Integer.class, facilityId);
        assertEquals(0, badRows);
        Integer backdated = jdbcTemplate.queryForObject("select count(*) from payments p join parking_sessions s on s.id = p.session_id where s.facility_id = ?::uuid and p.payment_time < now() - interval '1 day'",
                Integer.class, facilityId);
        assertTrue(backdated > 0);

        // Second run adds nothing
        DemoDataService.Result again = demoDataService.seed(UUID.fromString(facilityId), 14, 7L, ZoneId.of("Asia/Kolkata"));
        assertFalse(again.seeded());

        mockMvc.perform(get("/reports/analytics").param("tz", "Asia/Kolkata").header("Authorization", bearer(adminToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kpis.entries", greaterThan(20)))
                .andExpect(jsonPath("$.kpis.netRevenue", greaterThan(0.0)));

        // A seeded active vehicle can be checked out normally
        String demoTicket = jdbcTemplate.queryForObject("""
                select t.ticket_number from parking_sessions s join tickets t on t.id = s.ticket_id
                left join payments p on p.session_id = s.id
                where s.facility_id = ?::uuid and s.status = 'ACTIVE' and t.ticket_number like 'DM-%' and p.id is null limit 1
                """, String.class, facilityId);
        String demoSession = lookup(demoTicket, "$.sessionId");
        mockMvc.perform(post("/sessions/{id}/exit", demoSession).header("Authorization", bearer(exitToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().isOk());
    }

    // ------------------------------------------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------------------------------------------

    private void setup(String timing, int slots) throws Exception {
        String admin = "admin-enh-" + UUID.randomUUID();
        String invite = facilityRepository.count() > 0
                ? invitationService.createInvitation(new com.parkassist.auth.dto.CreateInvitationRequest(null, com.parkassist.auth.entity.UserRole.ADMIN, 72), "system").code()
                : null;
        String body = """
                {"facilityName":"Enhancement Facility","facilityType":"MALL","address":"Pune","adminName":"Manager","username":"%s","password":"%s"%s}
                """.formatted(admin, PASSWORD, invite == null ? "" : ",\"invitationCode\":\"" + invite + "\"");
        String onboarding = mockMvc.perform(post("/auth/onboarding").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        facilityId = JsonPath.read(onboarding, "$.facilityId");
        adminToken = login(admin, PASSWORD);
        areaId = createArea("Main Deck", slots);
        mockMvc.perform(post("/pricing-rules").header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"areaId\":null,\"vehicleCategory\":\"FOUR_WHEELER\",\"supportsEv\":false,\"pricingModel\":\"HOURLY\",\"baseRate\":20.00,\"hourlyRate\":30.00,\"paymentTiming\":\"%s\",\"slabs\":[]}".formatted(timing)))
                .andExpect(status().isCreated());
        entryToken = staff("STAFF_ENTRY");
        exitToken = staff("STAFF_EXIT");
    }

    private String createArea(String name, int slots) throws Exception {
        String area = mockMvc.perform(post("/parking-areas").header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"%s\",\"areaType\":\"SLOT_BASED\",\"supportsEv\":false,\"supportedCategories\":[\"FOUR_WHEELER\"],\"featureIds\":[]}".formatted(name)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(area, "$.id");
        if (slots > 0) {
            mockMvc.perform(post("/slots/generate").header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                            .content("{\"areaId\":\"%s\",\"prefix\":\"S-\",\"count\":%d,\"startNumber\":1,\"supportsEv\":false,\"supportedCategories\":[\"FOUR_WHEELER\"]}".formatted(id, slots)))
                    .andExpect(status().isCreated());
        }
        return id;
    }

    private String staff(String role) throws Exception {
        String username = role.toLowerCase() + "-" + UUID.randomUUID();
        mockMvc.perform(post("/staff").header("Authorization", bearer(adminToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Operator\",\"username\":\"%s\",\"password\":\"%s\",\"role\":\"%s\"}".formatted(username, PASSWORD, role)))
                .andExpect(status().isCreated());
        return login(username, PASSWORD);
    }

    private String enter(String plate) throws Exception {
        return JsonPath.read(enterJson(plate, "{}"), "$.ticket.ticketNumber");
    }

    /** Full entry workflow; {@code extraSessionFields} is merged into the session request body. */
    private String enterJson(String plate, String extraSessionFields) throws Exception {
        String rec = mockMvc.perform(post("/parking/recommend").header("Authorization", bearer(entryToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"preference\":\"ANY\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String vehicle = mockMvc.perform(post("/vehicles").header("Authorization", bearer(entryToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"licensePlate\":\"%s\"}".formatted(plate)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String assignment = mockMvc.perform(post("/parking/assign").header("Authorization", bearer(entryToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleId\":\"%s\",\"areaId\":\"%s\",\"slotId\":\"%s\",\"preference\":\"ANY\"}".formatted(
                                JsonPath.read(vehicle, "$.id"), JsonPath.read(rec, "$.recommendation.areaId"), JsonPath.read(rec, "$.recommendation.slotId"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String extra = extraSessionFields.trim();
        String fields = extra.equals("{}") ? "" : "," + extra.substring(1, extra.length() - 1);
        return mockMvc.perform(post("/sessions").header("Authorization", bearer(entryToken)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assignmentId\":\"%s\"%s}".formatted(JsonPath.read(assignment, "$.assignmentId"), fields)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
    }

    private String lookup(String query, String path) throws Exception {
        String json = mockMvc.perform(get("/tickets/lookup").param("query", query).header("Authorization", bearer(exitToken)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, path);
    }

    private void backdate(String sessionId, int minutes) {
        UUID id = UUID.fromString(sessionId);
        Instant target = Instant.now().minus(Duration.ofMinutes(minutes)).minusSeconds(20);
        entityManager.flush();
        jdbcTemplate.update("update parking_sessions set entry_time = ? where id = ?", java.sql.Timestamp.from(target), id);
        entityManager.clear();
    }

    private void enableBankTransfer() throws Exception {
        mockMvc.perform(put("/payment-settings/BANK_TRANSFER").header("Authorization", bearer(adminToken))
                        .contentType(MediaType.APPLICATION_JSON).content(bankJson("HDFC0001234", "50100234567890")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true));
    }

    private static String bankJson(String ifsc, String account) {
        return """
                {"enabled":true,"accountHolderName":"Sunrise Parking Pvt Ltd","accountNumber":"%s","bankName":"HDFC Bank",
                 "ifscCode":"%s","branchName":"Baner","upiId":"sunrise@okhdfcbank","instructions":"Share the UTR with the exit desk."}
                """.formatted(account, ifsc);
    }

    private String login(String username, String password) throws Exception {
        String json = mockMvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(username, password)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.token");
    }

    private void flushAndClear() {
        entityManager.flush();
        entityManager.clear();
    }

    private static String bearer(String token) {
        return "Bearer " + token;
    }
}
