import { useCallback, useEffect, useMemo, useState } from "react";
import { rankPayers, type PayerPerson } from "./payer-search.ts";

export type PayerPeopleLoader = (signal: AbortSignal) => Promise<PayerPerson[]>;

/**
 * Small data hook for the who-paid step. Pass `people` from a ledger read, or
 * `loadPeople` when the composing screen wants this hook to fetch.
 */
export function usePayerPeople({
  people: peopleProp,
  loadPeople,
  recentIds: recentProp,
  initialQuery = "",
}: {
  people?: PayerPerson[];
  loadPeople?: PayerPeopleLoader;
  recentIds?: string[];
  initialQuery?: string;
} = {}) {
  const [loaded, setLoaded] = useState<PayerPerson[]>(peopleProp ?? []);
  const [query, setQuery] = useState(initialQuery);
  const [recentIds, setRecentIds] = useState<string[]>(recentProp ?? []);
  const [status, setStatus] = useState<"idle" | "loading" | "error">(
    loadPeople ? "loading" : "idle",
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (peopleProp) setLoaded(peopleProp);
  }, [peopleProp]);

  useEffect(() => {
    if (recentProp) setRecentIds(recentProp);
  }, [recentProp]);

  useEffect(() => {
    if (!loadPeople) return;
    const controller = new AbortController();
    setStatus("loading");
    setError(null);
    void loadPeople(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        setLoaded(rows);
        setStatus("idle");
      })
      .catch((caught) => {
        if (controller.signal.aborted) return;
        setStatus("error");
        setError(
          caught instanceof Error ? caught.message : "Unable to load people.",
        );
      });
    return () => controller.abort();
  }, [loadPeople]);

  const people = useMemo(
    () => rankPayers(loaded, query, recentIds),
    [loaded, query, recentIds],
  );

  const remember = useCallback((id: string) => {
    setRecentIds((ids) => [id, ...ids.filter((existing) => existing !== id)]);
  }, []);

  const replacePerson = useCallback((next: PayerPerson) => {
    setLoaded((rows) =>
      rows.map((row) => (row.id === next.id ? next : row)),
    );
  }, []);

  return {
    query,
    setQuery,
    people,
    all: loaded,
    recentIds,
    remember,
    replacePerson,
    status,
    error,
  };
}
