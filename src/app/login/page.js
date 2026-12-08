'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { AppTitle } from '@/components/app-title';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { LoginForm } from '@/features/auth/login-form';
import { RegisteredNotice } from '@/features/auth/registered-notice';

// FR2 Log in screen (UC2)
export default function LoginPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-4">
      <AppTitle />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1>Log in</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* Reading the address needs its own boundary, so the rest of the page still prerenders */}
          <Suspense fallback={null}>
            <RegisteredNotice />
          </Suspense>
          <LoginForm />
        </CardContent>
        <CardFooter>
          <Link
            href="/register"
            className={buttonVariants({ variant: 'link', size: 'lg', className: 'w-full' })}
          >
            Create an account
          </Link>
        </CardFooter>
      </Card>
    </main>
  );
}
