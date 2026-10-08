import { useEffect, useState } from "react";

export function useDebouncedValue(value: string, delay = 300): string {
    const [debouncedValue, setDebouncedValue] = useState(value);

    useEffect(() => {
        const timeout = window.setTimeout(() => setDebouncedValue(value), delay);
        return () => window.clearTimeout(timeout);
    }, [value, delay]);

    return debouncedValue;
}
