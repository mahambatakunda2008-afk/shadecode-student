# Flite's legacy install target unconditionally installs bin/flite_time,
# although the Android runtime only links the static libraries and the default
# configured voice build does not produce that optional host utility. Remove
# only that install command, preserving installation of headers, the configured
# voice executable, and every static library used by the JNI runtime.
set(flitetts_main_makefile "${FLITE_SOURCE_DIR}/main/Makefile")
file(READ "${flitetts_main_makefile}" flitetts_main_makefile_contents)
set(flitetts_time_install_line "\t\$(INSTALL) -m 755 \$(BINDIR)/flite_time \$(DESTDIR)\$(INSTALLBINDIR)\n")
string(FIND "${flitetts_main_makefile_contents}" "${flitetts_time_install_line}" flitetts_time_install_index)
if(flitetts_time_install_index EQUAL -1)
    message(FATAL_ERROR "Expected Flite flite_time install command was not found; refusing to patch an unknown Makefile.")
endif()
string(REPLACE "${flitetts_time_install_line}" "" flitetts_main_makefile_contents "${flitetts_main_makefile_contents}")
file(WRITE "${flitetts_main_makefile}" "${flitetts_main_makefile_contents}")

execute_process(
    COMMAND "${MAKE_EXECUTABLE}" -C "${FLITE_SOURCE_DIR}" install
    RESULT_VARIABLE flite_install_result
)
if(NOT flite_install_result EQUAL 0)
    message(FATAL_ERROR "Flite installation failed (exit ${flite_install_result}).")
endif()
