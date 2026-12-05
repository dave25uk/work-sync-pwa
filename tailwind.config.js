/** @type {import('tailwindcss').Config} */
export default {
    content: ['./index.html', './src/**/*.js'],
    theme: {
        extend: {
            // System font stack: renders as SF Pro on iOS and Segoe UI on
            // Windows, and needs no network request, so the PWA stays offline-first.
            fontFamily: {
                sans: [
                    '-apple-system',
                    'BlinkMacSystemFont',
                    '"Segoe UI"',
                    'Roboto',
                    '"Helvetica Neue"',
                    'Arial',
                    'sans-serif',
                ],
            },
            boxShadow: {
                card: '0 1px 2px 0 rgb(15 23 42 / 0.04), 0 1px 3px -1px rgb(15 23 42 / 0.06)',
                lift: '0 4px 12px -2px rgb(15 23 42 / 0.10), 0 2px 4px -2px rgb(15 23 42 / 0.06)',
                sheet: '0 -10px 40px -12px rgb(15 23 42 / 0.28)',
            },
            keyframes: {
                fadeIn: {
                    from: { opacity: '0' },
                    to: { opacity: '1' },
                },
                slideUp: {
                    from: { transform: 'translateY(100%)' },
                    to: { transform: 'translateY(0)' },
                },
            },
            animation: {
                'fade-in': 'fadeIn 180ms ease-out',
                'slide-up': 'slideUp 260ms cubic-bezier(0.32, 0.72, 0, 1)',
            },
        },
    },
    plugins: [],
};

