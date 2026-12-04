import type {NextConfig} from "next";

const config: NextConfig = {
    turbopack: {root: process.cwd()},
    poweredByHeader: false,
    logging: {incomingRequests: {ignore: [/^\/auth\/callback(?:\?|$)/]}},
};
export default config;
