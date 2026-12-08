function validFacts(facts) {
  return facts?.known === true && Number.isSafeInteger(facts.hoursSeconds) && facts.hoursSeconds >= 0 &&
    Number.isSafeInteger(facts.orders) && facts.orders >= 0;
}

export function createRhythmSimulationState() {
  let activePeriodId = null;
  let hoursDeltaSeconds = 0;
  let ordersDelta = 0;

  function selectPeriod(periodId) {
    if (periodId === activePeriodId) return;
    activePeriodId = periodId;
    hoursDeltaSeconds = 0;
    ordersDelta = 0;
  }

  function deltasFor(periodId, facts) {
    selectPeriod(periodId);
    if (!validFacts(facts)) return {known:false,hoursSeconds:null,orders:null};
    return {
      known:true,
      hoursSeconds:hoursDeltaSeconds,
      orders:ordersDelta
    };
  }

  function valuesFor(periodId, facts) {
    const deltas=deltasFor(periodId,facts);
    if (!deltas.known) return deltas;
    return {
      known:true,
      hoursSeconds:facts.hoursSeconds + deltas.hoursSeconds,
      orders:facts.orders + deltas.orders
    };
  }

  function setDeltas(periodId, facts, deltas) {
    selectPeriod(periodId);
    if (!validFacts(facts) || !Number.isSafeInteger(deltas?.hoursSeconds) || deltas.hoursSeconds < 0 ||
        !Number.isSafeInteger(deltas?.orders) || deltas.orders < 0) return false;
    hoursDeltaSeconds = deltas.hoursSeconds;
    ordersDelta = deltas.orders;
    return true;
  }

  function reset(periodId) {
    selectPeriod(periodId);
    hoursDeltaSeconds = 0;
    ordersDelta = 0;
  }

  return Object.freeze({valuesFor,deltasFor,setDeltas,reset});
}
