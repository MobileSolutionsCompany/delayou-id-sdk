import type {NextConfig} from "next";

const config: NextConfig = {
    poweredByHeader: false,
    logging: {incomingRequests: {ignore: [/^\/auth\/callback(?:\?|$)/]}},
};
export default config;
