# UML State Transition Diagrams

These state machines cover appointment, lab-order, invoice, and bed lifecycles.

## Appointment

![Rendered appointment state diagram](rendered/state/appointment.png)

```mermaid
%%{init: {"theme": "redux-color", "look": "classic"}}%%
stateDiagram-v2
    [*] --> BOOKED
    BOOKED --> CHECKED_IN: check in
    BOOKED --> CANCELLED: cancel
    BOOKED --> NO_SHOW: mark no show
    CHECKED_IN --> IN_CONSULTATION: start consultation
    CHECKED_IN --> CANCELLED: cancel
    IN_CONSULTATION --> COMPLETED: complete consultation
    IN_CONSULTATION --> CANCELLED: cancel
    COMPLETED --> [*]
    CANCELLED --> [*]
    NO_SHOW --> [*]
```

## Lab order

![Rendered lab order state diagram](rendered/state/lab_order.png)

```mermaid
%%{init: {"theme": "redux-color", "look": "classic"}}%%
stateDiagram-v2
    [*] --> ORDERED
    ORDERED --> SAMPLE_COLLECTED: collect sample
    SAMPLE_COLLECTED --> RESULT_ENTERED: enter result
    RESULT_ENTERED --> VERIFIED: verify result
    VERIFIED --> [*]
```

## Invoice

![Rendered invoice state diagram](rendered/state/invoice.png)

```mermaid
%%{init: {"theme": "redux-color", "look": "classic"}}%%
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> ISSUED: issue invoice
    ISSUED --> PARTIALLY_PAID: payment below balance
    ISSUED --> PAID: payment settles balance
    PARTIALLY_PAID --> PARTIALLY_PAID: payment below balance
    PARTIALLY_PAID --> PAID: payment settles balance
    DRAFT --> CANCELLED: cancel
    ISSUED --> CANCELLED: cancel
    PARTIALLY_PAID --> CANCELLED: cancel
    PAID --> [*]
    CANCELLED --> [*]
```

## Bed

![Rendered bed state diagram](rendered/state/bed.png)

```mermaid
%%{init: {"theme": "redux-color", "look": "classic"}}%%
stateDiagram-v2
    [*] --> AVAILABLE
    AVAILABLE --> OCCUPIED: admit patient
    OCCUPIED --> AVAILABLE: discharge patient
    AVAILABLE --> MAINTENANCE: set maintenance
    MAINTENANCE --> AVAILABLE: restore bed
```

Bed state values are schema-backed; the transition labels describe admission/ward operations.
