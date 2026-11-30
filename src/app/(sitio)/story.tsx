"use client";

import { useEffect, useRef, useState } from "react";

export type StoryStep = {
  title: string;
  text: string;
  /** What the system records in this step, as its screens show it. */
  doc: string;
  record: string;
};

/**
 * The day of one box, told while the page scrolls (WMS-104): the steps are
 * a normal list, and the scene (`children`, drawn by the server) stays in
 * view next to them and shows the step that is crossing the middle of the
 * screen. The page scrolls as always: nothing is pinned by script and no
 * text lives inside the scene. Without JavaScript the list reads the same
 * and the scene shows the first step.
 */
export function Story({
  steps,
  children,
}: {
  steps: StoryStep[];
  children: React.ReactNode;
}) {
  const [step, setStep] = useState(1);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const items = Array.from(list.current?.children ?? []);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setStep(items.indexOf(entry.target) + 1);
        }
      },
      // A line a little below the middle of the screen.
      { rootMargin: "-55% 0px -45% 0px" },
    );
    for (const item of items) observer.observe(item);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className="story grid gap-x-12 lg:grid-cols-[5fr_7fr]"
      data-step={step}
    >
      <div
        aria-hidden="true"
        className="sticky top-16 z-10 -mx-4 border-b bg-background px-4 pt-3 sm:-mx-6 sm:px-6 lg:top-28 lg:order-2 lg:mx-0 lg:self-start lg:border-b-0 lg:px-0 lg:pt-0"
      >
        {children}
        <div className="relative h-12 lg:mt-3">
          {steps.map((item, index) => (
            <p
              key={item.doc}
              data-record={index + 1}
              className="story-record absolute inset-0 flex items-baseline gap-3 border-t pt-2.5 text-sm tabular-nums"
            >
              <span className="font-semibold whitespace-nowrap">
                {item.doc}
              </span>
              <span className="truncate text-muted-foreground">
                {item.record}
              </span>
            </p>
          ))}
        </div>
      </div>
      <ol ref={list} className="lg:order-1">
        {steps.map((item, index) => (
          <li
            key={item.title}
            data-active={step === index + 1}
            className="group flex min-h-[40svh] flex-col justify-center border-t py-8 first:border-t-0 lg:min-h-[44vh]"
          >
            <p className="text-sm font-semibold text-muted-foreground tabular-nums group-data-[active=true]:text-primary">
              Paso {index + 1} de {steps.length}
            </p>
            <h3 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              {item.title}
            </h3>
            <p className="mt-3 max-w-md text-lg text-pretty text-muted-foreground">
              {item.text}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
