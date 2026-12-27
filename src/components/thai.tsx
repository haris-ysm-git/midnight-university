import React from "react";

/**
 * Thai text. Browsers break Thai lines at word ends themselves. Splitting the words here
 * instead gave different words on the server and in the browser, which broke page loading.
 */
export function Thai({
  children,
  className = "",
  as: Component = "span",
}: {
  children?: React.ReactNode;
  className?: string;
  as?: React.ElementType;
}) {
  return (
    <Component className={className} lang="th">
      {children}
    </Component>
  );
}
