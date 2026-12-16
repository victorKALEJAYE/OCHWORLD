"use client";

import { useEffect } from "react";
import type { SearchFacts } from "@/algorithms/preferences";
import { noteSearch } from "@/frontend/client/preferences";
import type { SearchOutcome } from "@/shared/validation/discovery";

type Props = {
  search: SearchFacts;
  filters: SearchOutcome["filters"];
  sort: SearchOutcome["sort"];
  ids: string[];
  offset: number;
  rankingVersion: number | null;
};

/**
 * Teaches this browser's taste from the search's filters (never its words)
 * and remembers the results shown, so a later click, save or enquiry can be
 * reported with its position. Nothing is sent to the server from here.
 */
export function SearchTracker(props: Props) {
  const key = JSON.stringify(props);
  useEffect(() => {
    const p = JSON.parse(key) as Props;
    noteSearch(p.search, { filters: p.filters, sort: p.sort, ids: p.ids, offset: p.offset, rankingVersion: p.rankingVersion });
  }, [key]);
  return null;
}
