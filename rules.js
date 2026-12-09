// Status comes from facts. A what-if never writes the real record.
// ponytail: childcare and evening shift are context, not rules. Add them as inputs if a barrier besides the ride must move a label.

const PROGRAMS = [
  {
    id: "eastside",
    name: "Eastside Group Care",
    kind: "Nearby group care",
    capability: false,
    distance: "0.8 mi",
    cost: "$0",
    opening: "4 days",
    paperwork: "Not reached. The required capability is unmet.",
    needsRide: false,
    paymentUnknown: false,
    openingUnknown: false,
    fixture: false,
  },
  {
    id: "daybridge",
    name: "Daybridge Therapy",
    kind: "Daytime outpatient therapy",
    capability: true,
    distance: "3.1 mi",
    cost: "$0",
    opening: "Unknown",
    paperwork: "Proof of insurance",
    needsRide: false,
    paymentUnknown: true,
    openingUnknown: true,
    fixture: false,
  },
  {
    id: "evening",
    name: "Evening Harbor",
    kind: "Evening in-person care",
    capability: true,
    distance: "5.4 mi",
    cost: "$0",
    opening: "6 days",
    paperwork: "Proof of insurance",
    needsRide: true,
    paymentUnknown: false,
    openingUnknown: false,
    fixture: false,
  },
  {
    id: "westside",
    name: "Westside Therapy",
    kind: "Fixture with every check complete",
    capability: true,
    distance: "2.2 mi",
    cost: "$0",
    opening: "9 days",
    paperwork: "Insurance card on file in this fixture",
    needsRide: false,
    paymentUnknown: false,
    openingUnknown: false,
    fixture: true,
  },
];

const ROOM_CHECKS = [
  "Clinical suitability of virtual care",
  "Coverage for virtual care",
  "Privacy of the room",
  "Device access",
];

function initialState() {
  return {
    rideConfirmed: false,
    rideWhatIf: false,
    privateRoomWhatIf: false,
    previous: null,
  };
}

function rideOn(state, mode) {
  if (state.rideConfirmed) return true;
  return mode === "hypo" && state.rideWhatIf;
}

function roomOn(state, mode) {
  return mode === "hypo" && state.privateRoomWhatIf;
}

function checksFor(program, ride, room, rideIsRecorded) {
  if (!program.capability) {
    const checks = [
      {
        name: "Required capability",
        state: "unmet",
        detail: "Group care is not individual outpatient therapy.",
      },
      {
        name: "Payment route",
        state: "not-reached",
        detail: "Not reached while the capability is unmet.",
      },
      {
        name: "New-patient opening",
        state: "not-reached",
        detail: "Not reached while the capability is unmet.",
      },
      {
        name: "Ride for every visit",
        state: "not-reached",
        detail: program.distance + " away. Distance does not override the capability miss.",
      },
    ];
    if (room) checks.push(...roomChecks());
    return checks;
  }

  const checks = [
    {
      name: "Required capability",
      state: "met",
      detail: "Outpatient therapy.",
    },
    {
      name: "Payment route",
      state: program.paymentUnknown ? "unknown" : "met",
      detail: program.paymentUnknown
        ? "Maryland Medicaid route for this program is not confirmed."
        : "Priority Partners is recorded for this fixture.",
    },
    {
      name: "New-patient opening",
      state: program.openingUnknown ? "unknown" : "met",
      detail: program.openingUnknown ? "Unknown." : program.opening,
    },
    {
      name: "Ride for every visit",
      state: !program.needsRide ? "not-required" : ride ? "met" : "unmet",
      detail: !program.needsRide
        ? "This program does not require a ride in this fixture."
        : ride
          ? rideIsRecorded
            ? "Confirmed on the real record."
            : "Assumed only in this what-if."
          : "Not confirmed.",
    },
  ];
  if (room) checks.push(...roomChecks());
  return checks;
}

function roomChecks() {
  return ROOM_CHECKS.map((name) => ({
    name,
    state: "unknown",
    detail: "Opened by the private-room what-if. Not a fact on the record.",
  }));
}

function decide(program, state, mode) {
  const ride = rideOn(state, mode);
  const room = roomOn(state, mode);
  const checks = checksFor(program, ride, room, state.rideConfirmed);
  const roomNote = room
    ? "Private-room checks are hypothetical. They are not facts, and they do not make this program feasible."
    : "";

  if (!program.capability) {
    return {
      status: "Blocked",
      reason:
        "Group care does not provide the requested outpatient therapy. Being nearby does not override that.",
      owner: "Clinician",
      next: "Review alternatives. Distance does not override the missing capability.",
      fixture: false,
      checks,
      roomNote,
    };
  }

  if (program.paymentUnknown || program.openingUnknown) {
    return {
      status: "Unverified",
      reason: "The payment route and a new-patient opening are not confirmed.",
      owner: "Intake",
      next: "Confirm the payment route and whether a new-patient opening exists.",
      fixture: false,
      checks,
      roomNote,
    };
  }

  if (room) {
    return {
      status: "Unverified",
      reason:
        "A private room still needs clinical suitability, coverage, privacy, and a device. Those checks are open, so this is not feasible.",
      owner: "Clinician",
      next: "Review clinical suitability, coverage, privacy, and device access. Do not treat virtual care as ready.",
      fixture: false,
      checks,
      roomNote,
    };
  }

  if (program.needsRide && !ride) {
    return {
      status: "Conditional",
      reason: "Every visit needs a confirmed ride.",
      owner: "Navigator",
      next: "Confirm a ride for every evening visit.",
      fixture: false,
      checks,
      roomNote,
    };
  }

  return {
    status: "Feasible",
    reason: program.fixture
      ? "Fixture only: clinical fit and every required access check are already complete. This is not a promise of a slot."
      : "Required checks for this example are complete. This is not a promise of acceptance or a slot.",
    owner: "Intake",
    next: "Ask whether an intake slot can be offered. This is not an acceptance.",
    fixture: program.fixture,
    checks,
    roomNote,
  };
}

function verifyRide(state) {
  if (state.rideConfirmed) return state;
  const evening = PROGRAMS.find((program) => program.id === "evening");
  const before = decide(evening, state, "real");
  return {
    rideConfirmed: true,
    rideWhatIf: state.rideWhatIf,
    privateRoomWhatIf: state.privateRoomWhatIf,
    previous: { status: before.status, reason: before.reason },
  };
}

function draftEmail(program, state) {
  const real = decide(program, state, "real");
  const disclaimer =
    "This email does not promise acceptance, coverage, cost, or an appointment.";

  if (real.status === "Blocked") {
    return {
      sendable: false,
      subject: "",
      body: [
        "Do not send a referral.",
        program.name + " does not provide individual outpatient therapy. The program is group care.",
        "Distance: " + program.distance + ". Being closer does not override that miss.",
        "Clinician reviews alternatives.",
        disclaimer,
      ].join("\n"),
    };
  }

  const known = [
    "Patient: Maria R., synthetic record PT-002184.",
    "Request: outpatient therapy.",
    "Coverage on file: Maryland Medicaid, Priority Partners. This is a payer name on the record, not a coverage decision.",
    "Preferred language: Spanish.",
    "Works during the day.",
  ];
  if (state.rideConfirmed) {
    known.push("A ride is confirmed for every required visit.");
  }

  const unknown = ["Private space for virtual care is unknown."];
  if (program.needsRide && !state.rideConfirmed) {
    unknown.push("A ride for every evening visit is not confirmed.");
  }
  if (program.paymentUnknown) {
    unknown.push("The payment route for this program is not confirmed.");
  }
  if (program.openingUnknown) {
    unknown.push("A new-patient opening is not confirmed.");
  }

  let ask;
  if (real.status === "Unverified") {
    ask =
      "Please confirm whether Maryland Medicaid Priority Partners is a payable route for outpatient therapy at your program, and whether a new-patient opening exists. This note does not authorize payment or reserve a slot.";
  } else if (real.status === "Conditional") {
    ask =
      "A ride for every evening visit is not confirmed. Please wait for the navigator to confirm that ride before offering a slot. This note does not reserve an appointment.";
  } else {
    ask =
      "Please tell us if an intake slot can be offered. A reply is not an acceptance and does not create an appointment.";
  }

  return {
    sendable: true,
    subject: "Outpatient therapy inquiry — Maria R. (synthetic) — " + program.name,
    body: [
      "To: " + program.name,
      "This draft is shown here and is not sent.",
      "",
      "Known",
      ...known.map((line) => "- " + line),
      "",
      "Unknown",
      ...unknown.map((line) => "- " + line),
      "",
      "Ask",
      ask,
      "",
      disclaimer,
    ].join("\n"),
  };
}

function lineFor(program, result, state, lang) {
  const es = lang === "es";
  if (program.id === "eastside") {
    return es
      ? "No corresponde. El cuidado en grupo no es la terapia ambulatoria individual pedida. El clínico revisará otras opciones."
      : "Not a match. Group care is not the individual outpatient therapy that was requested. The clinician will review other options.";
  }
  if (program.id === "daybridge") {
    return es
      ? "Sin confirmar. Falta la vía de pago y un cupo para pacientes nuevos. Recepción lo verifica."
      : "Not confirmed. The payment route and a new-patient opening are still unknown. Intake owns that check.";
  }
  if (program.id === "evening") {
    if (state.rideConfirmed) {
      return es
        ? "El transporte para cada visita ya está confirmado, así que en este ejemplo el programa figura como alcanzable. Antes estaba condicionado porque faltaba el transporte. No es una promesa de un cupo."
        : "The ride for every visit is now confirmed, so this example treats the program as reachable. It was Conditional because the ride was missing. This is not a promise of a slot.";
    }
    return es
      ? "Es posible solo si hay transporte confirmado para cada visita. El navegador hace esa verificación."
      : "Possible only if a ride is confirmed for every visit. The navigator owns that check.";
  }
  return es
    ? "En este ejemplo figura como alcanzable porque las verificaciones ya están hechas. No es una promesa de un cupo."
    : "Shown as reachable in this example only because every required check is already complete. This is not a promise of a slot.";
}

function printSheet(state) {
  const lines = PROGRAMS.map((program) => {
    const result = decide(program, state, "real");
    return {
      id: program.id,
      name: program.name,
      status: result.status,
      en: lineFor(program, result, state, "en"),
      es: lineFor(program, result, state, "es"),
    };
  });

  const unknowns = {
    en: ["Private space for virtual care is unknown."],
    es: ["No se sabe si hay un espacio privado para la atención virtual."],
  };
  if (!state.rideConfirmed) {
    unknowns.en.push("A ride for every evening visit is not confirmed.");
    unknowns.es.push("No hay transporte confirmado para cada visita de la tarde.");
  }

  const next = PROGRAMS.map((program) => {
    const result = decide(program, state, "real");
    return {
      en: program.name + ": " + result.owner + " — " + result.next,
      es: spanishNext(program, result, state),
    };
  });

  return {
    en: {
      title: "Patient detail",
      disclaimer:
        "Synthetic example. Not a real patient. Not a guarantee of acceptance, coverage, or an appointment.",
      needLabel: "Need",
      need: "Outpatient therapy, requested by the clinician.",
      accessLabel: "Access summary",
      lines: lines.map((line) => ({ id: line.id, name: line.name, text: line.en })),
      unknownLabel: "Still unknown",
      unknowns: unknowns.en,
      nextLabel: "Next step",
      next: next.map((item) => item.en),
    },
    es: {
      title: "Detalle de la paciente",
      disclaimer:
        "Ejemplo sintético. No es una paciente real. No garantiza aceptación, cobertura ni una cita.",
      needLabel: "Necesidad",
      need: "Terapia ambulatoria, pedida por el clínico.",
      accessLabel: "Resumen de acceso",
      lines: lines.map((line) => ({ id: line.id, name: line.name, text: line.es })),
      unknownLabel: "Aún se desconoce",
      unknowns: unknowns.es,
      nextLabel: "Siguiente paso",
      next: next.map((item) => item.es),
    },
  };
}

function spanishNext(program, result, state) {
  if (program.id === "eastside") {
    return "Eastside Group Care: el clínico revisa otras opciones. La cercanía no cambia la capacidad que falta.";
  }
  if (program.id === "daybridge") {
    return "Daybridge Therapy: recepción confirma la vía de pago y si hay un cupo para pacientes nuevos.";
  }
  if (program.id === "evening" && !state.rideConfirmed) {
    return "Evening Harbor: el navegador confirma un transporte para cada visita de la tarde.";
  }
  if (program.id === "evening") {
    return "Evening Harbor: recepción puede preguntar por un cupo. Eso no es una aceptación.";
  }
  return "Westside Therapy: recepción puede preguntar por un cupo. En este ejemplo las verificaciones ya están hechas. No es una promesa.";
}

const Bridge = {
  PROGRAMS,
  initialState,
  decide,
  verifyRide,
  draftEmail,
  printSheet,
};

if (typeof module !== "undefined" && module.exports) module.exports = Bridge;
globalThis.Bridge = Bridge;
