"use client";

import "./styles.css";

import {
  EditorContent,
  type Editor as EditorInstance,
  type JSONContent,
  useEditor,
} from "@tiptap/react";
import { useEffect } from "react";
import { BubbleMenu } from "./extentions/bubble-menu";
import { registerExtensions } from "./extentions/register";

type EditorProps = {
  initialContent?: JSONContent | string;
  /** Controlled HTML string (syncs when the prop changes from outside the editor). */
  value?: string;
  onChange?: (html: string) => void;
  placeholder?: string;
  onUpdate?: (editor: EditorInstance) => void;
  onBlur?: () => void;
  onFocus?: () => void;
  className?: string;
  tabIndex?: number;
};

export function Editor({
  initialContent,
  value,
  onChange,
  placeholder,
  onUpdate,
  onBlur,
  onFocus,
  className,
  tabIndex,
}: EditorProps) {
  const editor = useEditor({
    extensions: registerExtensions({ placeholder }),
    content: value ?? initialContent,
    immediatelyRender: false,
    onBlur,
    onFocus,
    onUpdate: ({ editor }) => {
      onChange?.(editor.getHTML());
      onUpdate?.(editor);
    },
  });

  useEffect(() => {
    if (!editor || value === undefined) return;
    const current = editor.getHTML();
    if (current !== value) {
      editor.commands.setContent(value, false);
    }
  }, [editor, value]);

  if (!editor) return null;

  return (
    <>
      <EditorContent
        editor={editor}
        className={className}
        tabIndex={tabIndex}
      />
      <BubbleMenu editor={editor} />
    </>
  );
}
