# UML Object Diagram

![Rendered object diagram](rendered/object_diagram.png)

This is a schema-shaped example snapshot. The values are illustrative synthetic values, not
records read from a database. Links and attribute names follow `backend/prisma/schema.prisma`.

```mermaid
%%{init: {"theme": "redux-color", "look": "classic"}}%%
classDiagram
    class patient_1 {
        id = 101
        mrn = "HMS-DEMO-001"
        name = "Synthetic Patient"
    }
    class doctor_1 {
        id = 12
        registration_no = "SYNTH-12"
    }
    class appointment_1 {
        id = 9001
        patient_id = 101
        doctor_id = 12
        status = BOOKED
    }
    class consultation_1 {
        id = 7001
        appointment_id = 9001
    }
    class lab_order_1 {
        id = 5001
        consultation_id = 7001
        patient_id = 101
        status = ORDERED
    }
    patient_1 --> appointment_1 : patient
    doctor_1 --> appointment_1 : doctor
    appointment_1 --> consultation_1 : consultation
    consultation_1 --> lab_order_1 : lab order
```

`consultations` are unique per appointment in the schema; lab orders reference a consultation and
patient. This snapshot illustrates those relations without implying persisted example rows.
