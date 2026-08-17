
# UML Class Diagram

```mermaid
classDiagram

class User {
    +Int id
    +String name
    +String email
    +String passwordHash
    +String role
    +String status
}

class Patient {
    +Int id
    +Int userId
    +Date dateOfBirth
    +String gender
    +String bloodGroup
}

class Doctor {
    +Int id
    +Int userId
    +Int specialisationId
    +Int consultationFeeMinor
    +Int experienceYears
    +String status
}

class Admin {
    +Int id
    +Int userId
    +Int departmentId
    +String employeeId
    +String designation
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
    +String status
    +String reason
}

class Consultation {
    +Int id
    +Int appointmentId
    +String notes
    +DateTime completedAt
}

class ConsultationAmendment {
    +Int id
    +Int consultationId
    +Int authorUserId
    +String amendmentText
    +DateTime createdAt
}

class Prescription {
    +Int id
    +Int consultationId
    +DateTime issuedAt
}

class PrescriptionItem {
    +Int id
    +Int prescriptionId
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
}

class LabOrder {
    +Int id
    +Int consultationId
    +Int patientId
    +Int orderedByDoctorId
    +String status
    +DateTime orderedAt
}

class LabOrderItem {
    +Int id
    +Int labOrderId
    +Int labTestId
    +String value
    +String unit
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
    +String status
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
    +Int patientId
    +String number
    +String status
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
    +String method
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
    +BigInt id
    +Int actorUserId
    +String action
    +String entityType
    +Int entityId
    +DateTime createdAt
}

class RefreshToken {
    +Int id
    +Int userId
    +String tokenHash
    +DateTime expiresAt
    +DateTime revokedAt
}

class PasswordResetToken {
    +Int id
    +Int userId
    +String tokenHash
    +DateTime expiresAt
    +DateTime usedAt
}

class Medicine {
    +Int id
    +String name
    +String description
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

class AuthService {
    +register()
    +login()
    +refreshToken()
    +logout()
    +requestPasswordReset()
    +resetPassword()
}

class PatientService {
    +getPatient()
    +updatePatient()
}

class DoctorService {
    +getDoctors()
    +manageAvailability()
    +manageLeave()
}

class AppointmentService {
    +getAvailableSlots()
    +bookAppointment()
    +rescheduleAppointment()
    +cancelAppointment()
    +updateStatus()
}

class ConsultationService {
    +createConsultation()
    +completeConsultation()
    +addAmendment()
}

class PrescriptionService {
    +createPrescription()
    +getPrescription()
}

class LabService {
    +createLabOrder()
    +enterResult()
    +verifyResult()
}

class AdmissionService {
    +admitPatient()
    +dischargePatient()
}

class BillingService {
    +createInvoice()
    +addLineItem()
    +recordPayment()
}

class NotificationService {
    +createNotification()
    +markAsRead()
}

class AuditService {
    +recordAction()
}

User "1" --> "0..1" Patient
User "1" --> "0..1" Doctor
User "1" --> "0..1" Admin

Department "1" --> "0..*" Specialisation
Specialisation "1" --> "0..*" Doctor

Doctor "1" --> "0..*" DoctorAvailability
Doctor "1" --> "0..*" DoctorLeave

Patient "1" --> "0..*" Appointment
Doctor "1" --> "0..*" Appointment

Appointment "1" --> "0..1" Consultation
Consultation "1" --> "0..*" ConsultationAmendment

Consultation "1" --> "0..1" Prescription
Prescription "1" --> "1..*" PrescriptionItem

Consultation "1" --> "0..*" LabOrder
Patient "1" --> "0..*" LabOrder
LabOrder "1" --> "1..*" LabOrderItem
LabTest "1" --> "0..*" LabOrderItem

Ward "1" --> "1..*" Bed
Patient "1" --> "0..*" Admission
Bed "1" --> "0..*" Admission
Doctor "1" --> "0..*" Admission

Patient "1" --> "0..*" Invoice
Invoice "1" --> "1..*" InvoiceLineItem
Invoice "1" --> "0..*" Payment

User "1" --> "0..*" Notification
User "1" --> "0..*" AuditLog
User "1" --> "0..*" RefreshToken
User "1" --> "0..*" PasswordResetToken

Medicine "1" --> "0..*" MedicineInventory

AuthService ..> User
AuthService ..> RefreshToken
AuthService ..> PasswordResetToken

PatientService ..> Patient
PatientService ..> Appointment

DoctorService ..> Doctor
DoctorService ..> DoctorAvailability
DoctorService ..> DoctorLeave

AppointmentService ..> Appointment
AppointmentService ..> Patient
AppointmentService ..> Doctor

ConsultationService ..> Consultation
ConsultationService ..> Appointment
ConsultationService ..> ConsultationAmendment

PrescriptionService ..> Prescription
PrescriptionService ..> PrescriptionItem

LabService ..> LabOrder
LabService ..> LabOrderItem
LabService ..> LabTest

AdmissionService ..> Admission
AdmissionService ..> Bed
AdmissionService ..> Ward

BillingService ..> Invoice
BillingService ..> InvoiceLineItem
BillingService ..> Payment

NotificationService ..> Notification
AuditService ..> AuditLog
```
