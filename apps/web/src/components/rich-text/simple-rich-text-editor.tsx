"use client";

import { cn } from "@visyx/ui/cn";
import { Label } from "@visyx/ui/label";
import { Bold, Italic, List, ListOrdered } from "lucide-react";
import * as React from "react";

export interface SimpleRichTextEditorProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  className?: string;
}

function ToolbarToggle(props: {
  pressed: boolean;
  onPressedChange: () => void;
  children: React.ReactNode;
  ariaLabel: string;
}) {
  const { pressed, onPressedChange, children, ariaLabel } = props;

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={pressed}
      onClick={onPressedChange}
      className={cn(
        "inline-flex h-7 w-7 items-center justify-center rounded-md border px-0 py-0",
        "transition-colors",
        pressed
          ? "bg-background text-foreground border-ring"
          : "bg-muted/50 text-muted-foreground border-border hover:bg-muted/80",
      )}
    >
      {children}
    </button>
  );
}

export function SimpleRichTextEditor({
  id,
  label,
  value,
  onChange,
  placeholder = "Enter description...",
  error,
  className,
}: SimpleRichTextEditorProps) {
  const editorRef = React.useRef<HTMLDivElement>(null);
  const [activeStates, setActiveStates] = React.useState({
    bold: false,
    italic: false,
    unorderedList: false,
    orderedList: false,
  });

  React.useEffect(() => {
    if (!editorRef.current) return;
    if (editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || "";
    }
  }, [value]);

  const updateActiveStates = () => {
    // queryCommandState is deprecated, but used here to keep your original editor behavior.
    setActiveStates({
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      unorderedList: document.queryCommandState("insertUnorderedList"),
      orderedList: document.queryCommandState("insertOrderedList"),
    });
  };

  const handleInput = () => {
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
    updateActiveStates();
  };

  const handleSelectionChange = () => {
    updateActiveStates();
  };

  React.useEffect(() => {
    document.addEventListener("selectionchange", handleSelectionChange);
    return () => {
      document.removeEventListener("selectionchange", handleSelectionChange);
    };
  }, []);

  const execCommand = (command: string, commandValue?: string) => {
    document.execCommand(command, false, commandValue);
    editorRef.current?.focus();
    handleInput();
    // Ensure queryCommandState has updated after command.
    window.setTimeout(updateActiveStates, 0);
  };

  return (
    <div className={cn("space-y-2", className)}>
      {label ? (
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
      ) : null}

      <div
        className={cn(
          "border rounded-md overflow-hidden",
          error && "border-destructive",
        )}
      >
        {/* Toolbar */}
        <div className="flex items-center gap-1 p-2 border-b bg-muted/50">
          <ToolbarToggle
            pressed={activeStates.bold}
            onPressedChange={() => execCommand("bold")}
            ariaLabel="Bold"
          >
            <Bold className="h-4 w-4" />
          </ToolbarToggle>

          <ToolbarToggle
            pressed={activeStates.italic}
            onPressedChange={() => execCommand("italic")}
            ariaLabel="Italic"
          >
            <Italic className="h-4 w-4" />
          </ToolbarToggle>

          <div className="w-px h-4 bg-border mx-1" />

          <ToolbarToggle
            pressed={activeStates.unorderedList}
            onPressedChange={() => execCommand("insertUnorderedList")}
            ariaLabel="Bullet List"
          >
            <List className="h-4 w-4" />
          </ToolbarToggle>

          <ToolbarToggle
            pressed={activeStates.orderedList}
            onPressedChange={() => execCommand("insertOrderedList")}
            ariaLabel="Numbered List"
          >
            <ListOrdered className="h-4 w-4" />
          </ToolbarToggle>
        </div>

        {/* Editor */}
        <div
          ref={editorRef}
          contentEditable
          onInput={handleInput}
          onBlur={handleInput}
          onMouseUp={updateActiveStates}
          onKeyUp={updateActiveStates}
          className={cn(
            "min-h-[100px] p-3 text-sm outline-none bg-background",
            "focus-visible:ring-1 focus-visible:ring-ring",
            "[&_ul]:list-disc [&_ul]:ml-4 [&_ul]:my-2",
            "[&_ol]:list-decimal [&_ol]:ml-4 [&_ol]:my-2",
            "[&_li]:my-1",
            "[&_strong]:font-semibold",
            "[&_em]:italic",
            "empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground",
          )}
          data-placeholder={placeholder}
          suppressContentEditableWarning
        />
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
