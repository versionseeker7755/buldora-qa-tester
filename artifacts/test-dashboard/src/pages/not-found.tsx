import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";

export default function NotFound() {
  return (
    <div className="w-full flex items-center justify-center py-16">
      <Card className="w-full max-w-md mx-4">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2 items-center">
            <AlertCircle className="h-7 w-7 text-destructive" />
            <h1 className="text-2xl font-display font-bold">Page not found</h1>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            This page doesn't exist. Head back to the{" "}
            <Link href="/" className="text-primary hover:underline">dashboard</Link>.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
