import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';

const JWT_SECRET = process.env.JWT_SECRET || 'nexus-arena-secret-key-2024';

// Demo users (same as socket server)
const demoUsers = [
  { username: 'Player1', password: 'demo123' },
  { username: 'Player2', password: 'demo123' },
  { username: 'Player3', password: 'demo123' },
];

export async function POST(request: NextRequest) {
  try {
    const { username, password } = await request.json();

    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });
    }

    // Check demo users
    const demoUser = demoUsers.find(u => u.username === username && u.password === password);
    if (demoUser) {
      const token = jwt.sign({ userId: `demo_${username}`, username }, JWT_SECRET, { expiresIn: '7d' });

      const cookieStore = await cookies();
      cookieStore.set('token', token, {
        httpOnly: true,
        secure: process.env.COZE_PROJECT_ENV === 'PROD',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 7,
      });

      return NextResponse.json({
        success: true,
        user: { id: `demo_${username}`, username },
        token,
      });
    }

    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
