import { Inngest } from 'inngest';
export { RetryAfterError } from 'inngest';

export const inngest = new Inngest({
  id: 'content-pipeline-agent',
  name: 'Content Pipeline Agent',
});
