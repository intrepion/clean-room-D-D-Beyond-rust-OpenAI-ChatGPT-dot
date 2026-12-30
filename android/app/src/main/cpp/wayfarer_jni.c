#include <jni.h>
#include <limits.h>
#include "wayfarer.h"
JNIEXPORT jbyteArray JNICALL Java_com_intrepion_wayfarer_NativeBridge_execute(
    JNIEnv *env, jobject self, jbyteArray input) {
    (void)self;
    if (!input) return NULL;
    jsize len = (*env)->GetArrayLength(env,input);
    uint8_t *dst = wlm_input((size_t)len);
    if (!dst) return NULL;
    if (len) (*env)->GetByteArrayRegion(env,input,0,len,(jbyte *)dst);
    if ((*env)->ExceptionCheck(env)) return NULL;
    const uint8_t *output = wlm_execute();
    size_t size = wlm_output_len();
    if (!output || size > INT_MAX) return NULL;
    jbyteArray result = (*env)->NewByteArray(env,(jsize)size);
    if (result && size) (*env)->SetByteArrayRegion(env,result,0,(jsize)size,(const jbyte *)output);
    return (*env)->ExceptionCheck(env) ? NULL : result;
}
