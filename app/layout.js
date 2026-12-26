import './globals.css';

export const metadata = {
  title: 'B2H Redirect Checker',
  description: 'Authorized B2H redirect checker'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
