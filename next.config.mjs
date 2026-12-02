import path from "path";
import { fileURLToPath } from "url";
const root = path.dirname(fileURLToPath(import.meta.url));
export default {
  serverExternalPackages: ["pg", "pdfkit"],
  poweredByHeader: false,
  webpack: (config) => { config.resolve.alias["@"] = root; return config; },
};
