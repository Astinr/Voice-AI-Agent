export const defaultPort = Number(process.env.PORT || 3000);
export const bodyLimit = (path) => (path === "/speech" ? 610000 : 10000);
