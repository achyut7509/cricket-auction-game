import { createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server';

// TanStack Start's current API expects a handler option. Passing a callback
// that returns defaultStreamHandler itself causes SSR to return no Response.
const handler = createStartHandler({
  handler: defaultStreamHandler,
});

export default {
  fetch: handler,
};
