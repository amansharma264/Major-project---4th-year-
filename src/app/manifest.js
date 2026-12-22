export default function manifest() {
  return {
    name: 'Triple Shield Vault',
    short_name: 'Triple Shield',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0b1017',
    theme_color: '#0e151e',
    icons: [192, 512].map((size) => ({
      src: `/shield-${size}.png`,
      type: 'image/png',
      sizes: `${size}x${size}`,
    })),
  };
}
