"use client";
import { useEffect, useState } from "react";
import { choose, selected, apiFetch } from "@/lib/api";

export function HospitalPicker({ locked = false }: { locked?: boolean }) {
  const [list, set] = useState<{ name: string; id: string }[]>([]);
  const [id, pick] = useState("");
  const [error, fail] = useState("");
  useEffect(() => {
    const requested = new URLSearchParams(location.search).get("hospital");
    const preferred = requested || selected();
    apiFetch<{ name: string; id: string }[]>("/hospitals", {
      headers: { "x-hospital": "legacy" },
    })
      .then((all) => {
        set(all);
        const match = all.find((x) => x.id === preferred)?.id;
        if (requested && !match)
          fail("Unknown hospital. Check your link or select a hospital.");
        const value = match || "legacy";
        choose(value);
        pick(value);
      })
      .catch(() => fail("Could not load hospitals. Refresh to retry."));
  }, []);
  return (
    <label className="hospital-choice">
      Hospital workspace
      <select
        className="input"
        disabled={locked || !list.length}
        value={id}
        onChange={(e) => {
          choose(e.target.value);
          pick(e.target.value);
          fail("");
        }}
      >
        {list.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
            {x.id === "legacy" ? "" : " · " + x.id.slice(-6)}
          </option>
        ))}
      </select>
      {error && <span role="alert">{error}</span>}
    </label>
  );
}
