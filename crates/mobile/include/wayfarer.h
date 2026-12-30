#ifndef WAYFARER_H
#define WAYFARER_H
#include <stddef.h>
#include <stdint.h>
/* Copy input/output on one calling thread; pointers expire on the next call. */
uint8_t *wlm_input(size_t len);
const uint8_t *wlm_execute(void);
size_t wlm_output_len(void);
#endif
