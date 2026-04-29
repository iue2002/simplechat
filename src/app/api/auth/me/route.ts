import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'nexus-arena-secret-key-2024';

export async function GET() {
  try {
    const token = new URLSearchParams(document.cookie).get('token');
    // This won't work in Next.js API route - need to use cookies() from next/headers
    return NextResponse.json({ user: null });
  } catch (error) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}
