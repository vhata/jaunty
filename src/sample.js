import { manual } from "./history.js";
import { manualPlan } from "./plans.js";

// A fictional travel diary. Keep these separate from the Lisbon import exercise.
export function sampleHistory() {
  return [
    ["Coast to coast", "2024-04-03", "LHR", "JFK"],
    ["Coast to coast", "2024-04-07", "JFK", "SFO"],
    ["Coast to coast", "2024-04-14", "SFO", "LHR"],
    ["Lisbon in autumn", "2024-10-12", "LHR", "LIS"],
    ["Lisbon in autumn", "2024-10-18", "LIS", "LHR"],
    ["Cape summer", "2025-01-21", "LHR", "CPT"],
    ["Cape summer", "2025-02-03", "CPT", "LHR"],
    ["Paris in spring", "2025-04-02", "LHR", "CDG"],
    ["Paris in spring", "2025-04-06", "CDG", "LHR"],
    ["Back to Lisbon", "2025-06-12", "LHR", "LIS"],
    ["Back to Lisbon", "2025-06-15", "LIS", "LHR"],
    ["Sydney via Asia", "2025-11-11", "LHR", "SIN"],
    ["Sydney via Asia", "2025-11-12", "SIN", "SYD"],
    ["Sydney via Asia", "2025-11-29", "SYD", "HND"],
    ["Sydney via Asia", "2025-12-04", "HND", "LHR"],
  ].map(([trip, date, from, to]) => manual({ trip, date, from, to }));
}

// Fictional places for the same diary, so a trip shows more than flights.
export function samplePlans() {
  return [
    [
      "Back to Lisbon",
      "stay",
      "Casa do Miradouro",
      "Alfama, Lisbon",
      "2025-06-12",
      "15:00",
      "2025-06-15",
      "11:00",
    ],
    [
      "Back to Lisbon",
      "activity",
      "Fado at Tasca da Ponte",
      "Bairro Alto",
      "2025-06-13",
      "20:30",
      "",
      "23:00",
    ],
    [
      "Back to Lisbon",
      "rail",
      "Day trip to Sintra",
      "Rossio station",
      "2025-06-14",
      "09:10",
      "",
      "",
    ],
    [
      "Sydney via Asia",
      "stay",
      "Harbour Lantern Hotel",
      "The Rocks, Sydney",
      "2025-11-13",
      "14:00",
      "2025-11-29",
      "10:00",
    ],
    [
      "Sydney via Asia",
      "car",
      "Wattle Car Hire",
      "Sydney Airport",
      "2025-11-20",
      "09:00",
      "2025-11-24",
      "17:00",
    ],
  ].map(([trip, kind, title, place, start, startTime, end, endTime]) =>
    manualPlan({ trip, kind, title, place, start, startTime, end, endTime }),
  );
}
