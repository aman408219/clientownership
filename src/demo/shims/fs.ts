// Files become localStorage entries.
export default {
  existsSync: (path: string) => localStorage.getItem(path) !== null,
  mkdirSync: () => {},
  readFileSync: (path: string) => localStorage.getItem(path) ?? '',
  writeFileSync: (path: string, content: string) => localStorage.setItem(path, content),
  renameSync: (from: string, to: string) => {
    const content = localStorage.getItem(from) ?? '';
    localStorage.removeItem(from); // first, so that two copies never have to fit
    localStorage.setItem(to, content);
  },
};
