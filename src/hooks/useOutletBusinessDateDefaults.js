import { useEffect, useRef } from 'react';
import { resolveBusinessDate } from '../utils/businessDate';

const shiftDate = (dateValue, days) => {
  const date = new Date(`${dateValue}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Align untouched date filters with the selected outlet's current business day. */
export default function useOutletBusinessDateDefaults({
  outlets,
  selectedOutlet,
  setFrom,
  setTo,
  setDate,
  defaultFrom,
  defaultTo,
  defaultDate,
  daysBefore = 0,
}) {
  const lastAppliedRange = useRef(null);

  useEffect(() => {
    if (!outlets?.length) return;
    const businessToday = resolveBusinessDate(outlets, selectedOutlet);
    const businessFrom = shiftDate(businessToday, -Math.max(0, Number(daysBefore) || 0));
    const previous = lastAppliedRange.current;

    if (setFrom) {
      setFrom((current) => (
        current === defaultFrom || current === previous?.from ? businessFrom : current
      ));
    }
    if (setTo) {
      setTo((current) => (
        current === defaultTo || current === previous?.to ? businessToday : current
      ));
    }
    if (setDate) {
      setDate((current) => (
        current === defaultDate || current === previous?.date ? businessToday : current
      ));
    }

    lastAppliedRange.current = { from: businessFrom, to: businessToday, date: businessToday };
  }, [outlets, selectedOutlet, setFrom, setTo, setDate, defaultFrom, defaultTo, defaultDate, daysBefore]);
}
