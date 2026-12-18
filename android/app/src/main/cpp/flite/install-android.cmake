# Build the optional utility required by Flite's legacy install target.
# The Android runtime links the libraries directly, but upstream "make install"
# unconditionally copies bin/flite_time even though the default "make" target
# does not build it.
execute_process(
    COMMAND "${MAKE_EXECUTABLE}" -C "${FLITE_SOURCE_DIR}/main" "../bin/flite_time"
    RESULT_VARIABLE flite_time_result
)
if(NOT flite_time_result EQUAL 0)
    message(FATAL_ERROR "Failed to build Flite's flite_time install prerequisite (exit ${flite_time_result}).")
endif()

execute_process(
    COMMAND "${MAKE_EXECUTABLE}" -C "${FLITE_SOURCE_DIR}" install
    RESULT_VARIABLE flite_install_result
)
if(NOT flite_install_result EQUAL 0)
    message(FATAL_ERROR "Flite installation failed (exit ${flite_install_result}).")
endif()
