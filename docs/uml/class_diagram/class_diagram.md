# UML Class Diagrams

The diagrams describe the HMS domain and service layers. Money is stored as integer minor units
(paise). Attribute types such as `UserRole` are the enumerations listed in section 3.

## 1. Domain model

```mermaid
classDiagram
direction TB
class Admin {
    +Int id
    +Int userId
    +String employeeId
    +Int departmentId
    +String designation
}
class RefreshToken {
    +Int id
    +Int userId
    +String tokenHash
    +DateTime expiresAt
    +DateTime revokedAt
    +Int replacedById
}
class PasswordResetToken {
    +Int id
    +Int userId
    +String tokenHash
    +DateTime expiresAt
    +DateTime usedAt
}
class LoginAttempt {
    +Int id
    +Int userId
    +String email
    +Boolean success
    +String failureReason
    +String ipAddress
    +DateTime attemptedAt
}
class Patient {
    +Int id
    +Int userId
    +String mrn
    +String name
    +Date dateOfBirth
    +Gender gender
    +BloodGroup bloodGroup
    +String phone
    +String address
    +String emergencyContact
    +String allergies
    +String chronicConditions
    +DateTime deletedAt
}
class Doctor {
    +Int id
    +Int userId
    +Int specialisationId
    +String qualification
    +String registrationNo
    +Int yearsExperience
    +Int consultationFeeMinor
    +String bio
    +DoctorStatus status
}
class Department {
    +Int id
    +String name
    +String description
}
class Specialisation {
    +Int id
    +Int departmentId
    +String name
}
class DoctorAvailability {
    +Int id
    +Int doctorId
    +Int dayOfWeek
    +Time startTime
    +Time endTime
    +Int slotDurationMin
    +Date validFrom
    +Date validTo
}
class DoctorLeave {
    +Int id
    +Int doctorId
    +Date startDate
    +Date endDate
    +String reason
}
class Appointment {
    +Int id
    +Int patientId
    +Int doctorId
    +DateTime startsAt
    +DateTime endsAt
    +AppointmentStatus status
    +String reason
    +Int bookedByUserId
    +DateTime cancelledAt
    +String cancellationReason
    +Int rescheduledFromId
}
class Consultation {
    +Int id
    +Int appointmentId
    +String chiefComplaint
    +String findings
    +String diagnosis
    +String advice
    +Date followUpDate
    +DateTime completedAt
    +DateTime deletedAt
}
class ConsultationAmendment {
    +Int id
    +Int consultationId
    +Int authorUserId
    +String text
    +DateTime createdAt
}
class Prescription {
    +Int id
    +Int consultationId
    +DateTime issuedAt
    +DateTime deletedAt
}
class PrescriptionItem {
    +Int id
    +Int prescriptionId
    +Int medicineId
    +String drugName
    +String strength
    +String dose
    +String frequency
    +Int durationDays
    +String instructions
}
class LabTest {
    +Int id
    +String code
    +String name
    +String sampleType
    +Int priceMinor
    +String referenceRange
    +DateTime deletedAt
}
class LabOrder {
    +Int id
    +Int consultationId
    +Int patientId
    +Int orderedByDoctorId
    +LabOrderStatus status
    +DateTime orderedAt
}
class LabOrderItem {
    +Int id
    +Int labOrderId
    +Int labTestId
    +String value
    +String unit
    +String referenceRange
    +Boolean abnormalFlag
    +String reportFileUrl
    +Int verifiedByUserId
    +DateTime verifiedAt
}
class Ward {
    +Int id
    +String name
    +String type
    +Int floor
}
class Bed {
    +Int id
    +Int wardId
    +String number
    +BedStatus status
    +Int dailyChargeMinor
}
class Admission {
    +Int id
    +Int patientId
    +Int bedId
    +Int attendingDoctorId
    +DateTime admittedAt
    +DateTime dischargedAt
    +String dischargeSummary
}
class Invoice {
    +Int id
    +Int appointmentId
    +Int patientId
    +String number
    +InvoiceStatus status
    +Int totalMinor
    +DateTime issuedAt
}
class InvoiceLineItem {
    +Int id
    +Int invoiceId
    +String sourceType
    +Int sourceId
    +String description
    +Int quantity
    +Int unitPriceMinor
    +Int amountMinor
}
class Payment {
    +Int id
    +Int invoiceId
    +Int amountMinor
    +PaymentMethod method
    +String reference
    +Int receivedByUserId
    +DateTime receivedAt
}
class Notification {
    +Int id
    +Int userId
    +String type
    +String title
    +String body
    +DateTime readAt
    +DateTime createdAt
}
class AuditLog {
    +Int id
    +Int actorUserId
    +String action
    +String entityType
    +Int entityId
    +Json beforeJson
    +Json afterJson
    +String ipAddress
    +DateTime createdAt
}
class Medicine {
    +Int id
    +String name
    +String genericName
    +String manufacturer
    +String strength
    +String dosageForm
    +String unit
}
class MedicineInventory {
    +Int id
    +Int medicineId
    +String batchNumber
    +Int quantity
    +Int purchasePriceMinor
    +Int sellingPriceMinor
    +Date manufactureDate
    +Date expiryDate
}
User "1" --> "0..1" Patient : account
User "1" --> "0..1" Doctor : account
User "1" --> "0..1" Admin : account
User "1" --> "0..*" RefreshToken
User "1" --> "0..*" PasswordResetToken
User "1" --> "0..*" LoginAttempt
User "1" --> "0..*" Notification
User "1" --> "0..*" AuditLog : actor
User "1" --> "0..*" Appointment : bookedBy
User "1" --> "0..*" ConsultationAmendment : author
User "1" --> "0..*" LabOrderItem : verifiedBy
User "1" --> "0..*" Payment : receivedBy
RefreshToken "0..1" --> "0..1" RefreshToken : replacedBy
Department "1" --> "0..*" Specialisation
Department "0..1" --> "0..*" Admin
Specialisation "1" --> "0..*" Doctor
Doctor "1" *-- "0..*" DoctorAvailability
Doctor "1" *-- "0..*" DoctorLeave
Patient "1" --> "0..*" Appointment
Doctor "1" --> "0..*" Appointment
Appointment "0..1" --> "0..1" Appointment : rescheduledFrom
Appointment "1" --> "0..1" Consultation
Appointment "1" --> "0..1" Invoice
Consultation "1" *-- "0..*" ConsultationAmendment
Consultation "1" *-- "0..1" Prescription
Prescription "1" *-- "1..*" PrescriptionItem
Medicine "0..1" --> "0..*" PrescriptionItem
Medicine "1" --> "0..*" MedicineInventory
Consultation "1" --> "0..*" LabOrder
Patient "1" --> "0..*" LabOrder
Doctor "1" --> "0..*" LabOrder : orderedBy
LabOrder "1" *-- "1..*" LabOrderItem
LabTest "1" --> "0..*" LabOrderItem
Ward "1" *-- "1..*" Bed
Patient "1" --> "0..*" Admission
Bed "1" --> "0..*" Admission
Doctor "1" --> "0..*" Admission : attending
Patient "1" --> "0..*" Invoice
Invoice "1" *-- "1..*" InvoiceLineItem
Invoice "1" *-- "0..*" Payment
```

## 2. Service layer

Each service depends on the domain classes it reads or writes (dashed arrows).

```mermaid
classDiagram
direction LR
class Admission
class Appointment
class AuditLog
class Bed
class Consultation
class ConsultationAmendment
class DoctorAvailability
class DoctorLeave
class Invoice
class InvoiceLineItem
class LabOrder
class LabOrderItem
class LabTest
class LoginAttempt
class Notification
class PasswordResetToken
class Patient
class Payment
class Prescription
class RefreshToken
class User
class Ward
class AuthService {
    +register()
    +login()
    +refreshToken()
    +logout()
    +requestPasswordReset()
    +resetPassword()
}
class RbacPolicy {
    +requirePermission(resource, action)
}
class PatientService {
    +searchPatients()
    +getPatientProfile()
    +updatePatient()
    +generateMrn()
}
class DoctorSchedulingService {
    +saveAvailability()
    +removeAvailability()
    +recordLeave()
}
class AppointmentService {
    +getAvailableSlots()
    +bookAppointment()
    +rescheduleAppointment()
    +cancelAppointment()
    +transitionAppointment()
}
class ConsultationService {
    +openConsultation()
    +completeConsultation()
    +addAmendment()
    +getHistory()
}
class LabOrderService {
    +createLabOrder()
    +collectSample()
    +enterResults()
    +verifyResults()
}
class LabTestService {
    +listTests()
    +createTest()
    +updateTest()
    +deleteTest()
}
class WardService {
    +manageWardsAndBeds()
    +admitPatient()
    +dischargePatient()
    +getOccupancy()
}
class BillingService {
    +postCharge()
    +issueInvoice()
    +cancelInvoice()
    +recordPayment()
}
class NotificationService {
    +createNotification()
    +listNotifications()
    +markAsRead()
    +sendEmail()
}
class AuditService {
    +recordAuditLog()
}
AuthService ..> User
AuthService ..> RefreshToken
AuthService ..> PasswordResetToken
AuthService ..> LoginAttempt
AuthService ..> NotificationService
RbacPolicy ..> User
PatientService ..> Patient
PatientService ..> AuditService
DoctorSchedulingService ..> DoctorAvailability
DoctorSchedulingService ..> DoctorLeave
DoctorSchedulingService ..> Appointment
DoctorSchedulingService ..> Notification
AppointmentService ..> Appointment
AppointmentService ..> DoctorAvailability
AppointmentService ..> DoctorLeave
AppointmentService ..> NotificationService
ConsultationService ..> Consultation
ConsultationService ..> ConsultationAmendment
ConsultationService ..> Prescription
ConsultationService ..> Appointment
ConsultationService ..> Invoice
ConsultationService ..> AuditService
LabOrderService ..> LabOrder
LabOrderService ..> LabOrderItem
LabOrderService ..> NotificationService
LabTestService ..> LabTest
WardService ..> Ward
WardService ..> Bed
WardService ..> Admission
BillingService ..> Invoice
BillingService ..> InvoiceLineItem
BillingService ..> Payment
NotificationService ..> Notification
AuditService ..> AuditLog
```

## 3. Enumerations

| Enumeration | Values |
|---|---|
| `UserRole` | PATIENT, DOCTOR, RECEPTIONIST, ADMIN, LAB_TECHNICIAN, PHARMACIST, SUPER_ADMIN |
| `UserStatus` | ACTIVE, INACTIVE, SUSPENDED |
| `AppointmentStatus` | BOOKED, CHECKED_IN, IN_CONSULTATION, COMPLETED, CANCELLED, NO_SHOW |
| `BedStatus` | AVAILABLE, OCCUPIED, MAINTENANCE |
| `DoctorStatus` | ACTIVE, ON_LEAVE, INACTIVE, RETIRED |
| `Gender` | MALE, FEMALE, OTHER |
| `InvoiceStatus` | DRAFT, ISSUED, PARTIALLY_PAID, PAID, CANCELLED |
| `LabOrderStatus` | ORDERED, SAMPLE_COLLECTED, RESULT_ENTERED, VERIFIED |
| `PaymentMethod` | CASH, CARD, UPI |
| `BloodGroup` | A_POSITIVE, A_NEGATIVE, B_POSITIVE, B_NEGATIVE, AB_POSITIVE, AB_NEGATIVE, O_POSITIVE, O_NEGATIVE |
