import { useCallback, useEffect, useState } from "react";
import type { PlannerState } from "@/domain/types";
import { loadStoredState, saveStoredState } from "@/export/json";

const MAX_HISTORY_ITEMS = 50;

type PlannerHistory = {
  past: PlannerState[];
  present: PlannerState;
  future: PlannerState[];
};

function createPlannerHistory(state: PlannerState): PlannerHistory {
  return { past: [], present: state, future: [] };
}

export function usePlannerHistory() {
  const [history, setHistory] = useState<PlannerHistory>(() => createPlannerHistory(loadStoredState()));
  const state = history.present;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  useEffect(() => {
    saveStoredState(state);
  }, [state]);

  const commitPlannerState = useCallback((nextStateOrUpdater: PlannerState | ((current: PlannerState) => PlannerState)) => {
    setHistory((current) => {
      const nextState = typeof nextStateOrUpdater === "function" ? nextStateOrUpdater(current.present) : nextStateOrUpdater;
      if (nextState === current.present) return current;
      return {
        past: [...current.past.slice(-(MAX_HISTORY_ITEMS - 1)), current.present],
        present: nextState,
        future: []
      };
    });
  }, []);

  const undoPlannerState = useCallback(() => {
    setHistory((current) => {
      const previous = current.past.at(-1);
      if (!previous) return current;
      return {
        past: current.past.slice(0, -1),
        present: previous,
        future: [current.present, ...current.future].slice(0, MAX_HISTORY_ITEMS)
      };
    });
  }, []);

  const redoPlannerState = useCallback(() => {
    setHistory((current) => {
      const next = current.future[0];
      if (!next) return current;
      return {
        past: [...current.past.slice(-(MAX_HISTORY_ITEMS - 1)), current.present],
        present: next,
        future: current.future.slice(1)
      };
    });
  }, []);

  return {
    state,
    canUndo,
    canRedo,
    commitPlannerState,
    undoPlannerState,
    redoPlannerState
  };
}
