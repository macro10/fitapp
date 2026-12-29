/** The type size of a number inside a ring: smaller from 4 characters ("10.5"), which would touch the ring. */
export const ringTextClass = (value, normal = 'text-sm') => (`${value}`.length >= 4 ? 'text-[0.6875rem]' : normal);
