// A screen an advisor answers the first time it opens (sim/campaign/guidance.ts noteVisit).
import { useEffect } from "react";
import { noteVisit, type Place } from "../sim/campaign/guidance";
import { useStore } from "./store";

/** Tells the guidance this screen is open; its advisor's word, if due, comes up over it. */
export function useVisit(place: Place) {
  useEffect(() => {
    useStore.getState().command((g) => (noteVisit(g, place), null));
  }, [place]);
}
