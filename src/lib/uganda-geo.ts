"use client";

import { useEffect, useState } from "react";

/** subcounty -> parish -> villages, for one district. */
export type DistrictTree = Record<string, Record<string, string[]>>;

const cache = new Map<string, Promise<unknown>>();

function load<T>(path: string): Promise<T> {
  let pending = cache.get(path);
  if (!pending) {
    // Inside then() so that a missing fetch rejects instead of throwing.
    pending = Promise.resolve()
      .then(() => fetch(path))
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load ${path}`);
        return res.json();
      });
    // A failed download must be retried next time, not remembered.
    pending.catch(() => cache.delete(path));
    cache.set(path, pending);
  }
  return pending as Promise<T>;
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** The district names, and the chosen district's places once it has loaded. */
export function useUgandaAreas(district: string) {
  const [districts, setDistricts] = useState<string[]>([]);
  const [tree, setTree] = useState<{ district: string; data: DistrictTree } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    load<string[]>("/geo/ug/districts.json")
      .then((list) => live && setDistricts(list))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    // A name typed by hand is not in the list and has no file to fetch.
    if (!district || !districts.includes(district)) return;
    load<DistrictTree>(`/geo/ug/${slug(district)}.json`)
      .then((data) => live && setTree({ district, data }))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [district, districts]);

  return { districts, tree: tree && tree.district === district ? tree.data : null, failed };
}
