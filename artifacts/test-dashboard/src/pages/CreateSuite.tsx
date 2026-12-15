import { useForm, useFieldArray } from "react-hook-form";
import { useCreateSuite } from "@/hooks/use-test-suites";
import { useLocation, Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2, ArrowLeft, GripVertical } from "lucide-react";
import type { CreateTestSuiteRequest } from "@workspace/api-client-react";
import { isUnlocked } from "@/lib/dashboard-key";

export default function CreateSuite() {
  const createSuite = useCreateSuite();
  const [, setLocation] = useLocation();

  const { register, control, handleSubmit, formState: { errors } } = useForm<CreateTestSuiteRequest>({
    defaultValues: {
      name: "",
      description: "",
      targetUrl: "https://buldorainvest.com",
      testCases: [{ name: "", steps: "", order: 0 }]
    }
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "testCases"
  });

  const onSubmit = (data: CreateTestSuiteRequest) => {
    // Ensure order is set correctly
    const formattedData = {
      ...data,
      testCases: data.testCases.map((tc, index) => ({ ...tc, order: index }))
    };
    
    createSuite.mutate({ data: formattedData }, {
      onSuccess: () => {
        setLocation("/suites");
      }
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/suites" className="p-2 hover:bg-secondary rounded-full transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-3xl font-display font-bold">Create Test Suite</h1>
          <p className="text-muted-foreground mt-1">Define a new collection of Playwright test cases.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
        <Card>
          <CardHeader>
            <CardTitle>Suite Configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Suite Name <span className="text-destructive">*</span></label>
                <Input 
                  {...register("name", { required: "Name is required" })} 
                  placeholder="e.g. Authentication Flow" 
                />
                {errors.name && <span className="text-xs text-destructive">{errors.name.message}</span>}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Target URL <span className="text-destructive">*</span></label>
                <Input 
                  {...register("targetUrl", { required: "URL is required" })} 
                  placeholder="https://example.com" 
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Description</label>
              <Textarea 
                {...register("description")} 
                placeholder="What does this suite verify?" 
                className="h-20"
              />
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-bold font-display">Test Cases</h3>
            <Button 
              type="button" 
              variant="outline" 
              size="sm"
              onClick={() => append({ name: "", steps: "", order: fields.length })}
            >
              <Plus className="w-4 h-4 mr-2" /> Add Case
            </Button>
          </div>

          <div className="space-y-4">
            {fields.map((field, index) => (
              <Card key={field.id} className="relative group overflow-hidden border-border/50">
                <div className="absolute left-0 top-0 bottom-0 w-8 bg-secondary/50 flex flex-col items-center justify-center border-r border-border/50">
                  <span className="text-xs font-bold text-muted-foreground mb-2">{index + 1}</span>
                  <GripVertical className="w-4 h-4 text-muted-foreground/50" />
                </div>
                <CardContent className="pl-12 py-4 pr-12">
                  <div className="space-y-4">
                    <Input 
                      {...register(`testCases.${index}.name` as const, { required: true })} 
                      placeholder="Test Case Name (e.g. User can login with valid credentials)"
                      className="font-medium bg-transparent border-b-2 border-transparent hover:border-border focus:border-primary rounded-none px-0 h-8 shadow-none ring-0"
                    />
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Test Steps — one per line</label>
                      <Textarea 
                        {...register(`testCases.${index}.steps` as const, { required: true })} 
                        placeholder={"Navigate to https://buldorainvest.com\nWait 2000ms\nAssert visible body\nAssert title contains Buldora\nCrawl links"}
                        className="font-mono text-xs min-h-[120px] resize-y"
                      />
                      <p className="text-xs text-muted-foreground mt-1">
                        Always use the full URL (e.g. <span className="font-mono text-foreground">https://buldorainvest.com/investors</span>) — never localhost.
                        Available steps: <span className="font-mono text-foreground">Navigate to</span>, <span className="font-mono text-foreground">Click</span>, <span className="font-mono text-foreground">Assert visible</span>, <span className="font-mono text-foreground">Assert title contains</span>, <span className="font-mono text-foreground">Assert url contains</span>, <span className="font-mono text-foreground">Crawl links</span>, <span className="font-mono text-foreground">Deep crawl</span>, <span className="font-mono text-foreground">Screenshot</span>, <span className="font-mono text-foreground">Wait Nms</span>
                      </p>
                    </div>
                  </div>
                </CardContent>
                {fields.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => remove(index)}
                    className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 text-destructive hover:text-destructive hover:bg-destructive/10 transition-opacity"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}
              </Card>
            ))}
          </div>
        </div>

        <div className="flex justify-end pt-4 border-t border-border">
          <Button 
            type="submit" 
            size="lg" 
            variant="gradient"
            disabled={!isUnlocked() || createSuite.isPending}
          >
            {createSuite.isPending ? "Creating..." : "Save Test Suite"}
          </Button>
        </div>
      </form>
    </div>
  );
}
