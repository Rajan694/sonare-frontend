import React from 'react';

/** Simple loading skeleton shown while a lazy route chunk is still fetching. */
export const Skeleton = () => (
  <div className="flex flex-col gap-4 animate-pulse pt-6" aria-hidden>
    <div className="h-4 w-1/3 rounded bg-s4" />
    <div className="h-4 w-1/2 rounded bg-s4" />
    <div className="h-4 w-3/4 rounded bg-s4" />
  </div>
);
