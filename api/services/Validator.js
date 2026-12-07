export class Validator
{
    static isNonEmptyString(value)
    {
        return typeof value === 'string' && value.trim().length > 0;
    }

    static isValidEmail(value)
    {
        return Validator.isNonEmptyString(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    }

    static isValidPassword(value)
    {
        return Validator.isNonEmptyString(value) && value.length >= 8;
    }

    static isValidId(value)
    {
        return /^\d+$/.test(String(value));
    }

    static isBoolean(value)
    {
        return typeof value === 'boolean';
    }

    static isValidIp(value)
    {
        if(!Validator.isNonEmptyString(value)) return false;

        let parts = value.split('.');
        if(parts.length !== 4) return false;

        return parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255);
    }
}
