"use client";
import { useEffect, useState } from "react";

const NONE = { mtn: false, airtel: false, paypal: false };

/** Automatic payment methods the server can really take. Sending money and reporting the code always works. */
export function usePaymentMethods() {
  const [methods, setMethods] = useState(NONE);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/payment/mobile-money/")
      .then((response) => (response.ok ? response.json() : NONE))
      .then((result) => !cancelled && setMethods({ ...NONE, ...result }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return methods;
}
