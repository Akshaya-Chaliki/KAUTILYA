/**
 * Copy text to the clipboard and report whether it really worked.
 * navigator.clipboard is missing on plain-HTTP hosts (for example a LAN
 * address), so fall back to a hidden textarea and execCommand.
 */
export async function copyText(value: string): Promise<boolean> {
    try {
        if (navigator.clipboard) {
            await navigator.clipboard.writeText(value);
            return true;
        }
    } catch {
        // fall through to the legacy path
    }
    const area = document.createElement("textarea");
    area.value = value;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
        ok = document.execCommand("copy");
    } catch {
        ok = false;
    }
    area.remove();
    return ok;
}