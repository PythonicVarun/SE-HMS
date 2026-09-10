const MRN_PREFIX = "MRN";
const MRN_ID_WIDTH = 6;

export function generateMrn(patientId: number, year = new Date().getFullYear()): string {
    if (!Number.isInteger(patientId) || patientId <= 0) {
        throw new Error("Patient ID must be a positive integer.");
    }

    if (!Number.isInteger(year) || year < 2000 || year > 9999) {
        throw new Error("Invalid MRN year.");
    }

    return `${MRN_PREFIX}-${year}-${patientId.toString().padStart(MRN_ID_WIDTH, "0")}`;
}
