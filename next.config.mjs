/** @type {import('next').NextConfig} */
const nextConfig = {
    allowedDevOrigins: ['192.168.1.65'],
    experimental: {
        serverComponentsHmrCache: false,
        serverActions: {
            bodySizeLimit: '10mb', 
        },
    },
};

export default nextConfig;
