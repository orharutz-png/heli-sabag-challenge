"use client";

import { useEffect, useState } from "react";

/** Every CTA on a landing leads to the single registration slot (#register). */
export function CtaLink({ children, className = "btn btn-primary" }: { children: React.ReactNode; className?: string }) {
  return (
    <a href="#register" className={className} data-cta="register">
      {children}
    </a>
  );
}

/**
 * Mobile-only sticky CTA that scrolls to #register. Hidden while the form is on screen
 * and on wide screens. Never covers the form or the consent banner permanently.
 */
export function StickyCta({ label, className = "sticky-cta" }: { label: string; className?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const form = document.getElementById("register");
    if (!form || !("IntersectionObserver" in window)) return;
    let formVisible = true;
    const onScroll = () => setShow(!formVisible && window.scrollY > 400);
    const io = new IntersectionObserver(([e]) => {
      formVisible = !!e?.isIntersecting;
      onScroll();
    });
    io.observe(form);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return (
    <div className={className} data-visible={show} aria-hidden={!show}>
      <a href="#register" className="btn btn-primary btn-block" tabIndex={show ? 0 : -1} data-cta="register">
        {label}
      </a>
    </div>
  );
}
