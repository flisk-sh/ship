// What GitHub answers a clone without an account, for a repository in each state (src/watch.js, readRepo).
const SHA = 'c'.repeat(40);
export const publicRepo = async () => new Response(`001e# service=git-upload-pack\n0000015b${SHA} HEAD\0multi_ack\n003f${SHA} refs/heads/main\n0000`);
export const hiddenRepo = async () => new Response('Repository not found.', { status: 401 });
export const emptyRepo = async () => new Response(`001e# service=git-upload-pack\n000000b2${'0'.repeat(40)} capabilities^{}\0multi_ack\n0000`);
