if(NOT DEFINED FLITE_SOURCE_DIR OR NOT DEFINED FLITE_INSTALL_DIR OR NOT DEFINED FLITE_HOST)
    message(FATAL_ERROR "Flite install requires source, install and host paths.")
endif()

set(FLITE_HEADER_DIR "${FLITE_SOURCE_DIR}/include")
set(FLITE_LIBRARY_DIR "${FLITE_SOURCE_DIR}/build/${FLITE_HOST}/lib")
set(FLITE_DEST_INCLUDE "${FLITE_INSTALL_DIR}/include/flite")
set(FLITE_DEST_LIB "${FLITE_INSTALL_DIR}/lib")

file(GLOB FLITE_PUBLIC_HEADERS "${FLITE_HEADER_DIR}/*.h")
if(NOT FLITE_PUBLIC_HEADERS)
    message(FATAL_ERROR "Flite public headers were not generated.")
endif()

file(MAKE_DIRECTORY "${FLITE_DEST_INCLUDE}" "${FLITE_DEST_LIB}")
file(COPY ${FLITE_PUBLIC_HEADERS} DESTINATION "${FLITE_DEST_INCLUDE}")

foreach(FLITE_LIBRARY
    libflite_cmu_us_kal.a
    libflite_usenglish.a
    libflite_cmulex.a
    libflite.a
)
    set(FLITE_LIBRARY_PATH "${FLITE_LIBRARY_DIR}/${FLITE_LIBRARY}")
    if(NOT EXISTS "${FLITE_LIBRARY_PATH}")
        message(FATAL_ERROR "Required Flite library is missing: ${FLITE_LIBRARY_PATH}")
    endif()
    file(COPY "${FLITE_LIBRARY_PATH}" DESTINATION "${FLITE_DEST_LIB}")
endforeach()

message(STATUS "Installed Flite headers and four required static libraries for ${FLITE_HOST}.")
