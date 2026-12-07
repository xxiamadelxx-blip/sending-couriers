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

  function valuesFor(periodId, facts) {
    selectPeriod(periodId);
    if (!validFacts(facts)) return {known:false,hoursSeconds:null,orders:null};
    return {
      known:true,
      hoursSeconds:Math.max(0,facts.hoursSeconds + hoursDeltaSeconds),
      orders:Math.max(0,facts.orders + ordersDelta)
    };
  }

  function setValues(periodId, facts, values) {
    selectPeriod(periodId);
    if (!validFacts(facts) || !Number.isSafeInteger(values?.hoursSeconds) || values.hoursSeconds < 0 ||
        !Number.isSafeInteger(values?.orders) || values.orders < 0) return false;
    hoursDeltaSeconds = values.hoursSeconds - facts.hoursSeconds;
    ordersDelta = values.orders - facts.orders;
    return true;
  }

  function reset(periodId) {
    selectPeriod(periodId);
    hoursDeltaSeconds = 0;
    ordersDelta = 0;
  }

  return Object.freeze({valuesFor,setValues,reset});
}
