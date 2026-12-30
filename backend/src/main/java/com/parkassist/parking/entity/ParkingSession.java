package com.parkassist.parking.entity;

import com.parkassist.auth.entity.User;
import com.parkassist.facility.entity.Facility;
import com.parkassist.ticket.entity.Ticket;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "parking_sessions", indexes = {
        @jakarta.persistence.Index(name = "idx_session_facility_entry", columnList = "facility_id, entry_time"),
        @jakarta.persistence.Index(name = "idx_session_facility_status", columnList = "facility_id, status")
})
public class ParkingSession {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "facility_id", nullable = false, updatable = false)
    private Facility facility;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "ticket_id", nullable = false, unique = true, updatable = false)
    private Ticket ticket;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vehicle_id", nullable = false, updatable = false)
    private Vehicle vehicle;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "area_id", nullable = false, updatable = false)
    private ParkingArea area;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "slot_id", updatable = false)
    private ParkingSlot slot;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "entry_staff_id", nullable = false, updatable = false)
    private User entryStaff;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "exit_staff_id")
    private User exitStaff;

    @Column(name = "entry_time", nullable = false, updatable = false)
    private Instant entryTime;

    @Column(name = "exit_time")
    private Instant exitTime;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ParkingSessionStatus status = ParkingSessionStatus.ACTIVE;

    @Column(name = "estimated_duration_minutes")
    private Integer estimatedDurationMinutes;

    @Column(name = "upfront_paid_amount", precision = 12, scale = 2)
    private java.math.BigDecimal upfrontPaidAmount;

    /** Final server-calculated charge, frozen when the session is closed. */
    @Column(name = "final_charge", precision = 12, scale = 2)
    private java.math.BigDecimal finalCharge;

    /** Unpaid balance an administrator waived when authorising an exit override. */
    @Column(name = "waived_amount", precision = 12, scale = 2)
    private java.math.BigDecimal waivedAmount;

    @Column(name = "exit_override_reason", length = 500)
    private String exitOverrideReason;

    protected ParkingSession() {
    }

    public ParkingSession(Facility facility, Ticket ticket, Vehicle vehicle, ParkingArea area, ParkingSlot slot, User entryStaff) {
        this.facility = facility;
        this.ticket = ticket;
        this.vehicle = vehicle;
        this.area = area;
        this.slot = slot;
        this.entryStaff = entryStaff;
        if ((area.getAreaType() == ParkingAreaType.SLOT_BASED) != (slot != null)) {
            throw new IllegalArgumentException("Slot-based sessions require a slot; capacity-based sessions must not have one");
        }
    }

    @PrePersist
    void onPrePersist() {
        if (this.entryTime == null) {
            this.entryTime = Instant.now();
        }
    }

    public UUID getId() { return id; }
    public Facility getFacility() { return facility; }
    public Ticket getTicket() { return ticket; }
    public Vehicle getVehicle() { return vehicle; }
    public ParkingArea getArea() { return area; }
    public ParkingSlot getSlot() { return slot; }
    public User getEntryStaff() { return entryStaff; }
    public User getExitStaff() { return exitStaff; }
    public Instant getEntryTime() { return entryTime; }
    public void setEntryTime(Instant entryTime) { this.entryTime = entryTime; }
    public Instant getExitTime() { return exitTime; }
    public ParkingSessionStatus getStatus() { return status; }
    public Integer getEstimatedDurationMinutes() { return estimatedDurationMinutes; }
    public void setEstimatedDurationMinutes(Integer estimatedDurationMinutes) { this.estimatedDurationMinutes = estimatedDurationMinutes; }
    public java.math.BigDecimal getUpfrontPaidAmount() { return upfrontPaidAmount; }
    public void setUpfrontPaidAmount(java.math.BigDecimal upfrontPaidAmount) { this.upfrontPaidAmount = upfrontPaidAmount; }

    public java.math.BigDecimal getFinalCharge() { return finalCharge; }
    public void setFinalCharge(java.math.BigDecimal finalCharge) { this.finalCharge = finalCharge; }
    public java.math.BigDecimal getWaivedAmount() { return waivedAmount; }
    public String getExitOverrideReason() { return exitOverrideReason; }

    public void recordOverride(java.math.BigDecimal waivedAmount, String reason) {
        this.waivedAmount = waivedAmount;
        this.exitOverrideReason = reason;
    }

    public void complete(User exitStaff, Instant exitTime) {
        if (status != ParkingSessionStatus.ACTIVE) {
            throw new IllegalStateException("Only active sessions can be completed");
        }
        this.exitStaff = exitStaff;
        this.exitTime = exitTime;
        this.status = ParkingSessionStatus.COMPLETED;
    }
}
