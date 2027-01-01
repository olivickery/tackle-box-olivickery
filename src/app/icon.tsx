import { ImageResponse } from 'next/og';

// Browser tab / favicon: green "IQ" on black.
export const size = { width: 64, height: 64 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0b0b0b',
          borderRadius: 14,
          color: '#3dff50',
          fontSize: 38,
          fontWeight: 800,
          letterSpacing: -2,
        }}
      >
        IQ
      </div>
    ),
    size
  );
}
