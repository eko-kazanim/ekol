import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Eko-Kazanım Merkezi</CardTitle>
          <CardDescription>Hesabınıza giriş yapın.</CardDescription>
        </CardHeader>
        <CardContent>
          {/* LoginForm reads the query string, which needs a Suspense boundary under Cache Components. */}
          <Suspense>
            <LoginForm />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
